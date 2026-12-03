import { Activity, Filter, type LucideIcon, Moon, Sun } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Toaster } from 'sonner'
import type { CapturedRequest } from '../domain/captured-request'
import {
  type BackgroundMessage,
  monitorPortName,
  type PanelMessage,
  PING_INTERVAL_MS,
} from '../domain/messages'
import { getCapturedRequest } from '../storage/db'
import { onActivePatternsChanged, readActivePatterns } from '../storage/match-patterns'
import { MatchPatternsPage } from './MatchPatternsPage'
import { RequestDetails } from './RequestDetails'
import { useTheme } from './theme'
import { Button } from './ui/button'
import { Tooltip, TooltipProvider } from './ui/tooltip'

type View = 'details' | 'match-patterns'

/** A Captured Request in the list; `inFlight` until its saved record replaces it. */
type Row = CapturedRequest & { inFlight?: true }

/** Keeps each row's place: in-flight rows take their latest copy or go, new ones are appended. */
function withInFlight(rows: Row[], requests: CapturedRequest[]): Row[] {
  const live = new Map(requests.map((request) => [request.id, request]))
  const kept = rows.flatMap((row) => {
    const update = live.get(row.id)
    live.delete(row.id)
    if (!row.inFlight) return [row]
    return update ? [{ ...update, inFlight: true as const }] : []
  })
  return [
    ...kept,
    ...[...live.values()].map((request) => ({ ...request, inFlight: true as const })),
  ]
}

/** Puts the saved record where its in-flight copy was, or appends it. */
const withSaved = (rows: Row[], request: CapturedRequest): Row[] =>
  rows.some((row) => row.id === request.id)
    ? rows.map((row) => (row.id === request.id ? request : row))
    : [...rows, request]

export function App({ tabId }: { tabId: number }) {
  const [requests, setRequests] = useState<Row[]>([])
  const [patterns, setPatterns] = useState<string[]>([])
  const [view, setView] = useState<View>('details')
  // undefined follows the newest request; an id means the user stepped back from the end.
  const [selectedId, setSelectedId] = useState<string>()
  const theme = useTheme()
  const last = requests.length - 1
  // A selected In-flight Request that was dropped falls back to following the newest.
  const found = requests.findIndex((request) => request.id === selectedId)
  const selected = found < 0 ? last : found
  const select = (index: number) => setSelectedId(index === last ? undefined : requests[index].id)
  const onPrevious = selected > 0 ? () => select(selected - 1) : undefined
  const onNext = selected < last ? () => select(selected + 1) : undefined

  useEffect(() => {
    if (view !== 'details') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as Element
      if (target.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return
      if (event.key === 'k') onPrevious?.()
      if (event.key === 'j') onNext?.()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  })

  useEffect(() => {
    let port: chrome.runtime.Port
    const handle = async (message: BackgroundMessage) => {
      if (message.type === 'IN_FLIGHT_CHANGED')
        setRequests((current) => withInFlight(current, message.requests))
      else {
        const request = await getCapturedRequest(message.id)
        if (request) setRequests((current) => withSaved(current, request))
      }
    }
    // In arrival order, so a saved record replaces its in-flight copy before that copy is dropped.
    let queue = Promise.resolve()
    const onMessage = (message: BackgroundMessage) => {
      queue = queue
        .then(() => handle(message))
        .catch((err) => console.error('panel message failed', err))
    }
    // The background only drops the port when its service worker stops; connecting wakes it.
    const connect = () => {
      port = chrome.runtime.connect({ name: monitorPortName(tabId) })
      port.onMessage.addListener(onMessage)
      port.onDisconnect.addListener(connect)
      const list: PanelMessage = { type: 'LIST_IN_FLIGHT' }
      port.postMessage(list)
    }
    connect()
    // An open port alone no longer keeps the service worker alive; messages do.
    const ping: PanelMessage = { type: 'PING' }
    const timer = setInterval(() => port.postMessage(ping), PING_INTERVAL_MS)
    return () => {
      clearInterval(timer)
      port.onDisconnect.removeListener(connect)
      port.disconnect()
    }
  }, [tabId])

  useEffect(() => {
    void readActivePatterns().then(setPatterns)
    return onActivePatternsChanged(setPatterns)
  }, [])

  const toggleMatchPatterns = () =>
    setView(view === 'match-patterns' ? 'details' : 'match-patterns')

  return (
    <TooltipProvider>
      <div className="flex min-h-screen">
        <nav
          aria-label="Tracer"
          className="sticky top-0 flex h-screen w-8 shrink-0 flex-col items-center justify-end gap-1 border-r py-1"
        >
          <Tooltip label="Match patterns">
            <Button
              variant="icon"
              aria-label="Match patterns"
              aria-pressed={view === 'match-patterns'}
              onClick={toggleMatchPatterns}
            >
              <Filter />
            </Button>
          </Tooltip>
          <Tooltip label={theme.dark ? 'Light theme' : 'Dark theme'}>
            <Button
              variant="icon"
              aria-label="Dark theme"
              aria-pressed={theme.dark}
              onClick={theme.toggle}
            >
              {theme.dark ? <Sun /> : <Moon />}
            </Button>
          </Tooltip>
        </nav>
        <main className="main-pane min-w-0 flex-1">
          {view === 'match-patterns' ? (
            <MatchPatternsPage onBack={() => setView('details')} />
          ) : (
            <Details
              request={requests[selected]}
              onPrevious={onPrevious}
              onNext={onNext}
              capturing={patterns.length > 0}
              onOpenMatchPatterns={() => setView('match-patterns')}
            />
          )}
        </main>
      </div>
      <Toaster
        position="bottom-right"
        toastOptions={{ style: { borderRadius: 0, boxShadow: 'none' } }}
      />
    </TooltipProvider>
  )
}

function Details({
  request,
  onPrevious,
  onNext,
  capturing,
  onOpenMatchPatterns,
}: {
  request: Row | undefined
  onPrevious?: () => void
  onNext?: () => void
  capturing: boolean
  onOpenMatchPatterns: () => void
}) {
  if (!request)
    return capturing ? (
      <EmptyState icon={Activity} title="Waiting for a request">
        Requests that match your patterns on this tab show up here.
      </EmptyState>
    ) : (
      <EmptyState icon={Filter} title="Tracer isn't capturing">
        Add a Match pattern to start capturing requests on this tab.
        <Button variant="primary" className="mt-3" onClick={onOpenMatchPatterns}>
          Open Match patterns
        </Button>
      </EmptyState>
    )
  return (
    <RequestDetails
      request={request}
      inFlight={request.inFlight}
      onPrevious={onPrevious}
      onNext={onNext}
    />
  )
}

function EmptyState({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon
  title: string
  children: ReactNode
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <Icon aria-hidden className="mb-2 size-5 text-muted-foreground" />
      <p className="font-semibold">{title}</p>
      <p className="flex flex-col items-center text-muted-foreground">{children}</p>
    </div>
  )
}
