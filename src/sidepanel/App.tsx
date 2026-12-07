import {
  Activity,
  ClipboardPaste,
  Filter,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Settings2,
  Sun,
  Terminal,
} from 'lucide-react'
import { Tabs } from 'radix-ui'
import { useEffect, useRef, useState } from 'react'
import { Toaster, toast } from 'sonner'
import type { CapturedRequest } from '../domain/captured-request'
import { type ConsoleBuffer, EMPTY_CONSOLE, mergeConsoleEntry } from '../domain/console'
import { FOCUS_MODE_PERMISSIONS, focusModeMessage } from '../domain/focus-mode'
import { plural } from '../domain/format'
import { stringItems } from '../domain/guards'
import {
  groupHistory,
  isSnapshotItem,
  type SnapshotItem,
  timelineSections,
  visibleRows,
} from '../domain/history'
import { filterHistory, historyKinds } from '../domain/history-search'
import {
  type BackgroundMessage,
  monitorPortName,
  type PanelMessage,
  PING_INTERVAL_MS,
  type RecordingCommand,
} from '../domain/messages'
import { activeOnTab, isActive, type Recording, recordBlockedReason } from '../domain/recording'
import type { Snapshot, SnapshotRef } from '../domain/snapshot'
import {
  getCapturedRequest,
  getRecording,
  listCapturedRequests,
  listRecordedRequests,
  listRecordings,
  listSnapshotRefs,
  listSnapshots,
} from '../storage/db'
import { onActivePatternsChanged, readActivePatterns } from '../storage/match-patterns'
import { ConsolePage } from './ConsolePage'
import { EmptyState } from './EmptyState'
import {
  type ExportFormat,
  exportAnalyticsComparison,
  exportAnalyticsData,
  exportTimeline,
} from './ExportDialog'
import { HistoryFilters, HistorySidebar, type Row } from './HistorySidebar'
import { MatchPatternsPage } from './MatchPatternsPage'
import { PasteDialog } from './PasteDialog'
import { PendingRestoreBanner } from './PendingRestoreBanner'
import { RecordingsPanel } from './RecordingsPanel'
import { RecordingTimeline } from './RecordingTimeline'
import { RequestDetails } from './RequestDetails'
import { SettingsPage, useRecordingSettings } from './SettingsPage'
import { SidebarHeader } from './SidebarHeader'
import { SidebarResizeHandle, useSidebarWidth } from './SidebarResizeHandle'
import { SnapshotView } from './SnapshotView'
import { useTheme } from './theme'
import { Button } from './ui/button'
import { TAB } from './ui/cn'
import { Tooltip, TooltipProvider } from './ui/tooltip'
import { usePermission } from './usePermission'

type View = 'details' | 'console' | 'match-patterns' | 'settings' | 'snapshot'

const SIDEBAR_PINNED_KEY = 'tracer:sidebar-pinned'

/** `saved` with `request` put in Sent Time order, replacing any earlier copy. */
const withSaved = (saved: CapturedRequest[], request: CapturedRequest) =>
  [...saved.filter((row) => row.id !== request.id), request].sort((a, b) => b.sentAt - a.sentAt)

export function App({ tabId }: { tabId: number }) {
  const [saved, setSaved] = useState<CapturedRequest[]>([])
  const [inFlight, setInFlight] = useState<CapturedRequest[]>([])
  const [patterns, setPatterns] = useState<string[]>([])
  const [view, setView] = useState<View>('details')
  const [selectedId, setSelectedId] = useState<string>()
  // False once the user selects an older request; new requests from this tab then leave the selection alone.
  const [follow, setFollow] = useState(true)
  const wide = useWide()
  const [sidebarOpen, setSidebarOpen] = useState(wide)
  const [sidebarPinned, setSidebarPinned] = useState(
    () => localStorage.getItem(SIDEBAR_PINNED_KEY) === 'true',
  )
  const [sidebarWidth, setSidebarWidth] = useSidebarWidth()
  const pinSidebar = (value: boolean) => {
    localStorage.setItem(SIDEBAR_PINNED_KEY, String(value))
    setSidebarPinned(value)
  }
  const docked = wide && sidebarOpen
  const sidebarToggle = useRef<HTMLButtonElement>(null)
  const sidebar = useRef<HTMLElement>(null)
  const port = useRef<chrome.runtime.Port>(undefined)
  const theme = useTheme()
  const [pasting, setPasting] = useState(false)
  // Settles the save in progress when the background replies.
  const pasteReply = useRef<(message: BackgroundMessage) => void>(undefined)
  const [recordings, setRecordings] = useState<Recording[]>([])
  const active = recordings.find(activeOnTab(tabId))
  // Every request saved into a Recording.
  const [recorded, setRecorded] = useState<CapturedRequest[]>([])
  // Re-read on SNAPSHOT_SAVED; IndexedDB hands back Blob handles without reading the PNGs.
  const [snapshots, setSnapshots] = useState<SnapshotRef[]>([])
  // The lists say they are empty only once the history has loaded.
  const [loaded, setLoaded] = useState(false)
  const [fault, setFault] = useState<'history' | 'connection'>()
  const [failedCommand, setFailedCommand] = useState<RecordingCommand>()
  const [consoleBuffer, setConsoleBuffer] = useState<ConsoleBuffer>(EMPTY_CONSOLE)
  const errorCount = consoleBuffer.entries.filter(({ level }) => level === 'error').length
  const tabUrl = useTabUrl(tabId)
  const [sidebarTab, setSidebarTab] = useState('requests')
  const [timelineId, setTimelineId] = useState<string>()
  const timeline =
    sidebarTab === 'recordings' ? recordings.find(({ id }) => id === timelineId) : undefined
  // The open timeline's requests, newest first like `all`; they replace it for selection and stepping.
  const timelineRows = timeline && recorded.filter((request) => request.recordingId === timeline.id)
  // The Snapshot the viewer shows; kept when its Recording is deleted, so the viewer can say so.
  const [viewed, setViewed] = useState<Snapshot>()
  const [timelineSnapshots, setTimelineSnapshots] = useState<Snapshot[]>([])
  // `snapshots` changes on SNAPSHOT_SAVED and on delete, so the open timeline re-reads its own then.
  useEffect(() => {
    let current = true
    if (!snapshots.some(({ recordingId }) => recordingId === timelineId)) setTimelineSnapshots([])
    else if (timelineId)
      listSnapshots(timelineId).then(
        (read) => current && setTimelineSnapshots(read),
        (err) => console.error('reading the snapshots failed', err),
      )
    return () => {
      current = false
    }
  }, [timelineId, snapshots])
  const sections =
    timelineRows &&
    timelineSections(
      timelineRows,
      timelineSnapshots.filter(({ recordingId }) => recordingId === timeline.id),
    )
  // A new list starts by following this tab's newest request again.
  const showList = () => {
    setSelectedId(undefined)
    setFollow(true)
  }
  // Set by Record until this tab's Recording is active, whose timeline then opens.
  const [starting, setStarting] = useState(false)
  if (starting && active) {
    setStarting(false)
    setTimelineId(active.id)
    showList()
  }
  const sendCommand = (command: RecordingCommand) => {
    setFailedCommand(undefined)
    if (command === 'START_RECORDING') setStarting(true)
    const message: PanelMessage = { type: command }
    port.current?.postMessage(message)
  }
  const savedIds = new Set(saved.map((request) => request.id))
  const [pinnedIds, setPinnedIds] = useState(readPinnedIds)
  useEffect(() => localStorage.setItem(PINNED_IDS_KEY, JSON.stringify(pinnedIds)), [pinnedIds])
  const all: Row[] = [
    ...saved,
    ...inFlight
      .filter((request) => !savedIds.has(request.id) && request.recordingId === undefined)
      .map((request) => ({ ...request, inFlight: true as const })),
  ].sort((a, b) => b.sentAt - a.sentAt)
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const toggleSection = (key: string) =>
    setCollapsed((keys) => {
      const next = new Set(keys)
      if (!next.delete(key)) next.add(key)
      return next
    })
  const [search, setSearch] = useState('')
  const [chosenKind, setKind] = useState<string>()
  const kinds = historyKinds(all)
  // A kind whose chips are gone no longer filters.
  const kind = kinds.length > 1 ? chosenKind : undefined
  const filtered = filterHistory(all, search, kind)
  // Pinned requests sit in their own section above the days.
  const pinnedRows = filtered.filter((request) => pinnedIds.includes(request.id))
  const shown = new Set(filtered)
  // Page Visit start times and counts come from the whole history, not just the shown rows.
  const days = groupHistory(
    all,
    Date.now(),
    (request) => shown.has(request) && !pinnedIds.includes(request.id),
  )
  const list: Row[] = timelineRows ?? all
  // Stepping walks the shown, filtered order, a timeline's Snapshots included, and skips collapsed sections.
  const requests: (Row | SnapshotItem)[] = sections
    ? visibleRows([{ label: '', sections }], collapsed)
    : [...pinnedRows, ...visibleRows(days, collapsed)]
  const last = requests.length - 1
  // Requests from other tabs never take the selection.
  const newestOwn = list.find((request) => request.tabId === tabId)?.id
  const [followed, setFollowed] = useState(newestOwn)
  if (newestOwn !== followed) {
    setFollowed(newestOwn)
    if (follow) setSelectedId(newestOwn)
  }
  // A selection that left the list (a dropped In-flight Request) falls back to this tab's newest.
  const current =
    list.find((request) => request.id === selectedId) ??
    list.find((request) => request.id === newestOwn)
  // An open Snapshot in the shown order is where stepping starts.
  const viewedAt =
    view === 'snapshot' && viewed ? requests.findIndex(({ id }) => id === viewed.id) : -1
  const shownAt = viewedAt >= 0 ? viewedAt : current ? requests.indexOf(current) : -1
  // A hidden selection steps from where it would sit: before the first older unpinned row, or the first newer one in a timeline.
  const older = current
    ? requests.findIndex((row) =>
        timeline
          ? row.sentAt > current.sentAt
          : !pinnedIds.includes(row.id) && row.sentAt < current.sentAt,
      )
    : -1
  const before = shownAt >= 0 ? shownAt - 1 : (older < 0 ? requests.length : older) - 1
  const after = shownAt >= 0 ? shownAt + 1 : older
  const select = (row: Row | SnapshotItem) => {
    if (isSnapshotItem(row)) {
      setViewed(row.snapshot)
      setView('snapshot')
      return
    }
    setSelectedId(row.id)
    setFollow(row.id === newestOwn)
    setView('details')
  }
  const onPrevious = current && before >= 0 ? () => select(requests[before]) : undefined
  const onNext = current && after >= 0 && after <= last ? () => select(requests[after]) : undefined

  useEffect(() => {
    if (view !== 'details' && view !== 'snapshot') return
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
    const handle = async (message: BackgroundMessage) => {
      if (message.type === 'IN_FLIGHT_CHANGED') setInFlight(message.requests)
      else if (message.type === 'DELETE_FAILED')
        toast.error(
          message.recordingId ? "Couldn't delete the recording" : "Couldn't clear the history",
        )
      else if (message.type === 'REQUESTS_DELETED') {
        const gone = new Set(message.ids)
        setSaved((current) => current.filter((request) => !gone.has(request.id)))
        // Clear history clears every request pin (#38), not just the deleted ones.
        setPinnedIds([])
      } else if (message.type === 'MANUAL_PASTE_SAVED' || message.type === 'MANUAL_PASTE_FAILED')
        pasteReply.current?.(message)
      else if (message.type === 'REQUEST_CAPTURED') {
        const request = await getCapturedRequest(message.id)
        if (!request) return
        if (request.recordingId === undefined) setSaved((current) => withSaved(current, request))
        else setRecorded((current) => withSaved(current, request))
      } else if (message.type === 'RECORDING_CHANGED') {
        const recording = await getRecording(message.id)
        // A Recording that is gone was deleted, with everything in it.
        const kept = <T extends { recordingId?: string }>(items: T[]) =>
          items.filter(({ recordingId }) => recordingId !== message.id)
        if (!recording) {
          setRecorded(kept)
          setSnapshots(kept)
        }
        setRecordings((current) =>
          [
            ...current.filter(({ id }) => id !== message.id),
            ...(recording ? [recording] : []),
          ].sort((a, b) => b.startedAt - a.startedAt),
        )
      } else if (message.type === 'RECORDING_FAILED') setFailedCommand(message.command)
      else if (message.type === 'SNAPSHOT_SAVED') setSnapshots(await listSnapshotRefs())
      else if (message.type === 'FOCUS_MODE_ENGAGED') {
        const text = focusModeMessage(message)
        if (message.failed.length > 0) toast.warning(text)
        else toast(text)
      } else if (message.type === 'CONSOLE_LISTED') setConsoleBuffer(message)
      else if (message.type === 'CONSOLE_ENTRY_ADDED') {
        const { entry, truncated } = message
        setConsoleBuffer((buffer) => mergeConsoleEntry(buffer, entry, truncated))
      }
    }
    // In arrival order, after the history loads, so a saved record replaces its in-flight copy before that copy is dropped.
    let queue = Promise.all([
      listCapturedRequests().then((history) =>
        setSaved((current) => current.reduce(withSaved, history)),
      ),
      listRecordings().then(setRecordings),
      listRecordedRequests().then((stored) =>
        setRecorded((current) => current.reduce(withSaved, stored)),
      ),
      listSnapshotRefs().then(setSnapshots),
    ])
      .then(() => setLoaded(true))
      .catch((err) => {
        console.error('reading the history failed', err)
        setFault('history')
      })
    const onMessage = (message: BackgroundMessage) => {
      queue = queue
        .then(() => handle(message))
        .catch((err) => console.error('panel message failed', err))
    }
    // The background only drops the port when its service worker stops; connecting wakes it.
    const connect = () => {
      try {
        // The old port took any unanswered paste with it.
        pasteReply.current?.({ type: 'MANUAL_PASTE_FAILED' })
        const next = chrome.runtime.connect({ name: monitorPortName(tabId) })
        port.current = next
        next.onMessage.addListener(onMessage)
        next.onDisconnect.addListener(connect)
        const list: PanelMessage = { type: 'LIST_IN_FLIGHT' }
        next.postMessage(list)
        // The rail's error dot needs the Console before it is opened.
        const listConsole: PanelMessage = { type: 'LIST_CONSOLE' }
        next.postMessage(listConsole)
      } catch (err) {
        // For example "Extension context invalidated" after an update; only a reload recovers.
        console.error('connecting to the background failed', err)
        setFault('connection')
      }
    }
    connect()
    // An open port alone no longer keeps the service worker alive; messages do.
    const ping: PanelMessage = { type: 'PING' }
    const timer = setInterval(() => port.current?.postMessage(ping), PING_INTERVAL_MS)
    return () => {
      clearInterval(timer)
      port.current?.onDisconnect.removeListener(connect)
      port.current?.disconnect()
    }
  }, [tabId])

  useEffect(() => {
    void readActivePatterns().then(setPatterns)
    return onActivePatternsChanged(setPatterns)
  }, [])

  // Narrow: the overlay takes focus when it opens, so Escape and the arrow keys work at once.
  useEffect(() => {
    if (wide || !sidebarOpen) return
    const target =
      sidebar.current?.querySelector<HTMLElement>('[role="option"][tabindex="0"]') ??
      sidebar.current?.querySelector<HTMLElement>('input[type="search"]')
    target?.focus()
  }, [wide, sidebarOpen])

  const toggleView = (next: View) => {
    if (!wide || !sidebarPinned) setSidebarOpen(false)
    setView(view === next ? 'details' : next)
  }
  const toggleMatchPatterns = () => toggleView('match-patterns')
  const toggleConsole = () => {
    if (view !== 'console') {
      const list: PanelMessage = { type: 'LIST_CONSOLE' }
      port.current?.postMessage(list)
    }
    toggleView('console')
  }
  const recordingSettings = useRecordingSettings()
  const focusModePermitted = usePermission(FOCUS_MODE_PERMISSIONS)
  const savePaste = (text: string) =>
    new Promise<void>((resolve, reject) => {
      pasteReply.current = (message) => {
        pasteReply.current = undefined
        if (message.type !== 'MANUAL_PASTE_SAVED') return reject()
        setSelectedId(message.id)
        setFollow(true)
        setPasting(false)
        if (!wide) setSidebarOpen(false)
        resolve()
      }
      const save: PanelMessage = { type: 'SAVE_MANUAL_PASTE', text }
      port.current?.postMessage(save)
    })
  const showsDetails =
    !['console', 'match-patterns', 'settings'].includes(view) && !(view === 'snapshot' && viewed)
  // Match patterns has Upload, and empty Request Details its own call to action.
  const viewHasPrimary = view === 'match-patterns' || (showsDetails && !current)
  const sidebarLabel = sidebarOpen ? 'Hide captured requests' : 'Show captured requests'
  // Narrow: a pick closes the overlay; focus goes back to its toggle rather than to <body>.
  const closeOverlay = () => {
    if (wide) return
    setSidebarOpen(false)
    sidebarToggle.current?.focus()
  }

  return (
    <TooltipProvider>
      <div className="flex min-h-screen">
        <nav
          aria-label="Tracer"
          className="sticky top-0 flex h-screen w-8 shrink-0 flex-col items-center gap-1 bg-muted py-1"
        >
          <Tooltip label={sidebarLabel}>
            <Button
              ref={sidebarToggle}
              variant="icon"
              aria-label={sidebarLabel}
              aria-expanded={sidebarOpen}
              onClick={() => {
                if (sidebarOpen && sidebarPinned) pinSidebar(false)
                setSidebarOpen(!sidebarOpen)
              }}
              className="mb-auto"
            >
              {sidebarOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
            </Button>
          </Tooltip>
          <Tooltip label={errorCount > 0 ? `Console · ${plural(errorCount, 'error')}` : 'Console'}>
            <Button
              variant="icon"
              aria-label="Console"
              aria-describedby={errorCount > 0 ? 'console-errors' : undefined}
              aria-pressed={view === 'console'}
              onClick={toggleConsole}
              className="relative"
            >
              <Terminal />
              {errorCount > 0 && view !== 'console' && (
                <span className="absolute top-1 right-1 size-2 bg-destructive" />
              )}
            </Button>
          </Tooltip>
          <span id="console-errors" hidden>
            {plural(errorCount, 'error')}
          </span>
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
          <Tooltip label="Settings">
            <Button
              variant="icon"
              aria-label="Settings"
              aria-pressed={view === 'settings'}
              onClick={() => toggleView('settings')}
            >
              <Settings2 />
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
        {sidebarOpen && (
          <aside
            ref={sidebar}
            className={
              wide
                ? 'sticky top-0 h-screen shrink-0 overflow-y-auto border-r bg-background'
                : 'fixed inset-y-0 right-0 left-8 z-40 overflow-y-auto bg-background'
            }
            style={wide ? { width: sidebarWidth } : undefined}
            onKeyDown={(event) => {
              if (wide || event.key !== 'Escape') return
              if (search && sidebarTab === 'requests') return setSearch('')
              setSidebarOpen(false)
              sidebarToggle.current?.focus()
            }}
          >
            <SidebarHeader
              capturing={patterns.length > 0}
              last={all.find((request) => request.tabId === tabId && request.source !== 'manual')}
              onOpenMatchPatterns={toggleMatchPatterns}
              sidebarPinned={sidebarPinned}
              onPinSidebar={wide ? () => pinSidebar(!sidebarPinned) : undefined}
              clearCount={saved.length}
              onClear={() => {
                const clear: PanelMessage = { type: 'DELETE_CAPTURED_REQUESTS' }
                port.current?.postMessage(clear)
              }}
              onPaste={() => setPasting(true)}
            />
            <Tabs.Root
              value={sidebarTab}
              onValueChange={(value) => {
                setSidebarTab(value)
                showList()
              }}
            >
              <Tabs.List className="flex border-b px-1">
                {(['Requests', 'Recordings'] as const).map((label) => (
                  <Tabs.Trigger
                    key={label}
                    value={label.toLowerCase()}
                    // The red icon's meaning, for screen readers, without changing the tab's name.
                    aria-describedby={
                      label === 'Recordings' && active ? 'recordings-tab-live' : undefined
                    }
                    className={TAB}
                  >
                    {label}
                    {label === 'Recordings' && active && (
                      <Radio aria-hidden className="ml-1 inline size-3 text-destructive" />
                    )}
                  </Tabs.Trigger>
                ))}
              </Tabs.List>
              <span id="recordings-tab-live" hidden>
                This tab is recording
              </span>
              <Tabs.Content value="requests">
                <HistoryFilters
                  search={search}
                  onSearch={setSearch}
                  visible={filtered.length}
                  total={all.length}
                  kinds={kinds}
                  kind={kind}
                  onKind={setKind}
                />
                <HistorySidebar
                  days={days}
                  empty={
                    loaded
                      ? search.trim() || kind
                        ? 'No requests match.'
                        : 'No requests yet.'
                      : undefined
                  }
                  collapsed={collapsed}
                  onToggle={toggleSection}
                  selectedId={current?.id}
                  onSelect={select}
                  onPick={closeOverlay}
                  pinnedRows={pinnedRows}
                  order={requests}
                  onTogglePin={(id) =>
                    setPinnedIds(
                      pinnedIds.includes(id)
                        ? pinnedIds.filter((p) => p !== id)
                        : [...pinnedIds, id],
                    )
                  }
                />
              </Tabs.Content>
              <Tabs.Content value="recordings">
                <RecordingsPanel
                  recordings={recordings}
                  requests={recorded}
                  snapshots={snapshots}
                  active={active}
                  // The background checks the URL again at Start, so an unread one blocks nothing.
                  blockedReason={tabUrl === undefined ? undefined : recordBlockedReason(tabUrl)}
                  recordSnapshots={recordingSettings?.snapshots ?? false}
                  focusMode={recordingSettings?.focusMode ?? false}
                  focusModePermitted={focusModePermitted}
                  failed={failedCommand}
                  onCommand={sendCommand}
                  onDismiss={() => setFailedCommand(undefined)}
                  onOpen={(recording) => {
                    setTimelineId(recording.id)
                    showList()
                  }}
                  timeline={
                    timeline && (
                      <RecordingTimeline
                        recording={timeline}
                        onBack={() => {
                          setTimelineId(undefined)
                          showList()
                        }}
                        onDelete={() => {
                          const remove: PanelMessage = { type: 'DELETE_RECORDING', id: timeline.id }
                          port.current?.postMessage(remove)
                        }}
                        onExport={async ({ format, includeCredentials }) => {
                          const input = { recording: timeline, requests: timelineRows ?? [] }
                          const exporters: Record<ExportFormat, () => unknown> = {
                            timeline: async () =>
                              exportTimeline({
                                ...input,
                                // Read here, not from panel state, so an export never misses a Snapshot (a failed read fails the export).
                                snapshots: await listSnapshots(timeline.id),
                                includeCredentials,
                              }),
                            'analytics-data': () => exportAnalyticsData(input),
                            'analytics-comparison': () => exportAnalyticsComparison(input),
                          }
                          await exporters[format]()
                        }}
                        sections={sections ?? []}
                        // A Recording with Snapshots waits for them, so its empty message never flashes.
                        empty={
                          loaded &&
                          !snapshots.some(({ recordingId }) => recordingId === timeline.id)
                            ? 'No requests in this Recording yet.'
                            : undefined
                        }
                        collapsed={collapsed}
                        onToggle={toggleSection}
                        selectedId={viewedAt >= 0 ? viewed?.id : current?.id}
                        onSelect={select}
                        onPick={closeOverlay}
                        order={requests}
                      />
                    )
                  }
                />
              </Tabs.Content>
            </Tabs.Root>
          </aside>
        )}
        {docked && <SidebarResizeHandle width={sidebarWidth} onResize={setSidebarWidth} />}
        <main className="main-pane min-w-0 flex-1" inert={!wide && sidebarOpen}>
          {fault && (
            <div
              role="alert"
              className="mb-3 flex items-center gap-2 border border-destructive p-3"
            >
              <p className="flex-1">
                {fault === 'history'
                  ? "Tracer couldn't read the saved history."
                  : 'Tracer lost its connection to the browser.'}
              </p>
              <Button variant="outline" onClick={() => location.reload()}>
                Reload panel
              </Button>
            </div>
          )}
          {/* A Pending Restore exists only while Focus Mode is not engaged. */}
          {!recordings.some(isActive) && (
            <PendingRestoreBanner
              primary={!viewHasPrimary}
              onForget={(ids) => {
                const forget: PanelMessage = { type: 'FORGET_PENDING_RESTORE', ids }
                port.current?.postMessage(forget)
              }}
            />
          )}
          {view === 'console' ? (
            <ConsolePage
              buffer={consoleBuffer}
              blocked={!tabId || Boolean(tabUrl?.startsWith('chrome://'))}
              onBack={() => setView('details')}
              onClear={() => {
                const clear: PanelMessage = { type: 'CLEAR_CONSOLE' }
                port.current?.postMessage(clear)
              }}
            />
          ) : view === 'match-patterns' ? (
            <MatchPatternsPage onBack={() => setView('details')} />
          ) : view === 'settings' ? (
            <SettingsPage onBack={() => setView('details')} />
          ) : view === 'snapshot' && viewed ? (
            <SnapshotView
              snapshot={viewed}
              recording={recordings.find(({ id }) => id === viewed.recordingId)}
              onBack={() => setView('details')}
            />
          ) : (
            <Details
              request={current}
              onPrevious={onPrevious}
              onNext={onNext}
              stepping={!docked}
              capturing={patterns.length > 0}
              onOpenMatchPatterns={() => setView('match-patterns')}
              onPaste={() => setPasting(true)}
            />
          )}
        </main>
      </div>
      <PasteDialog open={pasting} onOpenChange={setPasting} onSave={savePaste} />
      <Toaster
        theme={theme.dark ? 'dark' : 'light'}
        position="bottom-right"
        toastOptions={{ style: { borderRadius: 0 } }}
      />
    </TooltipProvider>
  )
}

function Details({
  request,
  onPrevious,
  onNext,
  stepping,
  capturing,
  onOpenMatchPatterns,
  onPaste,
}: {
  request: Row | undefined
  onPrevious?: () => void
  onNext?: () => void
  stepping: boolean
  capturing: boolean
  onOpenMatchPatterns: () => void
  onPaste: () => void
}) {
  if (!request)
    return capturing ? (
      <EmptyState icon={Activity} title="Waiting for a request">
        Requests that match your patterns on this tab show up here.
        <Button variant="primary" className="mt-3" onClick={onPaste}>
          <ClipboardPaste aria-hidden />
          Paste payload
        </Button>
      </EmptyState>
    ) : (
      <EmptyState icon={Filter} title="Tracer isn't capturing">
        Add a Match pattern to start capturing requests on this tab.
        <Button variant="primary" className="mt-3" onClick={onOpenMatchPatterns}>
          Open Match patterns
        </Button>
        <Button variant="outline" className="mt-2" onClick={onPaste}>
          <ClipboardPaste aria-hidden />
          Paste payload
        </Button>
      </EmptyState>
    )
  return (
    <RequestDetails
      request={request}
      inFlight={request.inFlight}
      onPrevious={onPrevious}
      onNext={onNext}
      stepping={stepping}
    />
  )
}

const PINNED_IDS_KEY = 'tracer:pinned-entries'

/** Saved request pins; anything but an array of ids reads as none. */
function readPinnedIds(): string[] {
  try {
    return stringItems(JSON.parse(localStorage.getItem(PINNED_IDS_KEY) ?? '[]'))
  } catch {
    return []
  }
}

/** The tab's top-level URL, following its navigations; undefined until read, empty when Chrome gives none. */
function useTabUrl(tabId: number) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    chrome.tabs.get(tabId).then(
      (tab) => setUrl(tab.url ?? ''),
      () => setUrl(''),
    )
    const onUpdated = (id: number, change: { url?: string }) => {
      if (id === tabId && change.url !== undefined) setUrl(change.url)
    }
    chrome.tabs.onUpdated.addListener(onUpdated)
    return () => chrome.tabs.onUpdated.removeListener(onUpdated)
  }, [tabId])
  return url
}

const WIDE = '(min-width: 560px)'

/** True at the 560px breakpoint and wider (SOURCE.md §3.2). */
function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches)
  useEffect(() => {
    const query = window.matchMedia(WIDE)
    const onChange = () => setWide(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return wide
}
