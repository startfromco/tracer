import { Filter, Moon, Sun } from 'lucide-react'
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

export function App({ tabId }: { tabId: number }) {
  const [requests, setRequests] = useState<CapturedRequest[]>([])
  const [patterns, setPatterns] = useState<string[]>([])
  const [view, setView] = useState<View>('details')
  // undefined follows the newest request; an id means the user stepped back from the end.
  const [selectedId, setSelectedId] = useState<string>()
  const theme = useTheme()
  const last = requests.length - 1
  const selected = selectedId ? requests.findIndex((request) => request.id === selectedId) : last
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
    const onMessage = async (message: BackgroundMessage) => {
      if (message.type !== 'REQUEST_CAPTURED') return
      const request = await getCapturedRequest(message.id)
      if (request) setRequests((current) => [...current, request])
    }
    // The background only drops the port when its service worker stops; connecting wakes it.
    const connect = () => {
      port = chrome.runtime.connect({ name: monitorPortName(tabId) })
      port.onMessage.addListener(onMessage)
      port.onDisconnect.addListener(connect)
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
      <Toaster position="bottom-right" toastOptions={{ style: { borderRadius: 0 } }} />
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
  request: CapturedRequest | undefined
  onPrevious?: () => void
  onNext?: () => void
  capturing: boolean
  onOpenMatchPatterns: () => void
}) {
  if (!request)
    return capturing ? (
      <EmptyState title="Waiting for a request">
        Requests that match your patterns on this tab show up here.
      </EmptyState>
    ) : (
      <EmptyState title="Tracer isn't capturing">
        Add a Match pattern to start capturing requests on this tab.
        <Button variant="primary" className="mt-3" onClick={onOpenMatchPatterns}>
          Open Match patterns
        </Button>
      </EmptyState>
    )
  return <RequestDetails request={request} onPrevious={onPrevious} onNext={onNext} />
}

function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <p className="font-semibold">{title}</p>
      <p className="flex flex-col items-center text-muted-foreground">{children}</p>
    </div>
  )
}
