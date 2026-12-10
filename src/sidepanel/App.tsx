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
import { useCallback, useEffect, useRef, useState } from 'react'
import { Toaster } from 'sonner'
import { FOCUS_MODE_PERMISSIONS } from '../domain/focus-mode'
import { plural } from '../domain/format'
import { stringItems } from '../domain/guards'
import {
  groupHistory,
  isPageItem,
  isSnapshotItem,
  type PageItem,
  type SnapshotItem,
  timelineSections,
  visibleRows,
} from '../domain/history'
import { filterHistory, historyKinds } from '../domain/history-search'
import type { RecordingCommand } from '../domain/messages'
import { activeOnTab, isActive, recordBlockedReason } from '../domain/recording'
import type { Snapshot } from '../domain/snapshot'
import { listSnapshots } from '../storage/db'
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
import { PageVisitView } from './PageVisitView'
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
import { TAB, TAB_STRIP } from './ui/cn'
import { Tooltip, TooltipProvider } from './ui/tooltip'
import { usePanelConnection } from './usePanelConnection'
import { usePermission } from './usePermission'

type View = 'details' | 'console' | 'match-patterns' | 'settings' | 'snapshot' | 'page-visit'

const SIDEBAR_PINNED_KEY = 'tracer:sidebar-pinned'

export function App({ tabId }: { tabId: number }) {
  const [pinnedIds, setPinnedIds] = useState(readPinnedIds)
  const clearPins = useCallback(() => setPinnedIds([]), [])
  const {
    saved,
    inFlight,
    recordings,
    recorded,
    snapshots,
    loaded,
    fault,
    consoleBuffer,
    failedCommand,
    dismissFailure,
    send,
    savePaste: sendPaste,
  } = usePanelConnection(tabId, clearPins)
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
  const theme = useTheme()
  const [pasting, setPasting] = useState(false)
  const active = recordings.find(activeOnTab(tabId))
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
  // The selected Page Visit's section key; it is read back from the shown rows, so it vanishes with them.
  const [pageId, setPageId] = useState<string>()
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
    dismissFailure()
    if (command === 'START_RECORDING') setStarting(true)
    send({ type: command })
  }
  const savedIds = new Set(saved.map((request) => request.id))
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
  const requests: (Row | SnapshotItem | PageItem)[] = sections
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
  const page =
    view === 'page-visit'
      ? requests.find((row): row is PageItem => isPageItem(row) && row.id === pageId)
      : undefined
  // An open Snapshot or Page Visit in the shown order is where stepping starts.
  const openId = view === 'snapshot' ? viewed?.id : page?.id
  const viewedAt = openId ? requests.findIndex(({ id }) => id === openId) : -1
  const shownAt = viewedAt >= 0 ? viewedAt : current ? requests.indexOf(current) : -1
  // A hidden selection steps from where it would sit: before the first older unpinned row, or the first newer one in a timeline.
  const older = current
    ? requests.findIndex((row) =>
        timeline
          ? row.sentAt > current.sentAt
          : !isPageItem(row) && !pinnedIds.includes(row.id) && row.sentAt < current.sentAt,
      )
    : -1
  const before = shownAt >= 0 ? shownAt - 1 : (older < 0 ? requests.length : older) - 1
  const after = shownAt >= 0 ? shownAt + 1 : older
  const select = (row: Row | SnapshotItem | PageItem) => {
    if (isPageItem(row)) {
      setPageId(row.id)
      setView('page-visit')
      return
    }
    if (isSnapshotItem(row)) {
      setViewed(row.snapshot)
      setView('snapshot')
      return
    }
    setSelectedId(row.id)
    setFollow(row.id === newestOwn)
    setView('details')
  }
  const canStep = current || viewedAt >= 0
  const onPrevious = canStep && before >= 0 ? () => select(requests[before]) : undefined
  const onNext = canStep && after >= 0 && after <= last ? () => select(requests[after]) : undefined

  useEffect(() => {
    if (view !== 'details' && view !== 'snapshot' && view !== 'page-visit') return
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
    if (view !== 'console') send({ type: 'LIST_CONSOLE' })
    toggleView('console')
  }
  const recordingSettings = useRecordingSettings()
  const focusModePermitted = usePermission(FOCUS_MODE_PERMISSIONS)
  const savePaste = async (text: string) => {
    const id = await sendPaste(text)
    setSelectedId(id)
    setFollow(true)
    setPasting(false)
    if (!wide) setSidebarOpen(false)
  }
  const showsDetails =
    !['console', 'match-patterns', 'settings'].includes(view) &&
    !(view === 'snapshot' && viewed) &&
    !page
  // Match patterns has Upload, and empty Request Details its own call to action.
  const viewHasPrimary = view === 'match-patterns' || (showsDetails && !current)
  const sidebarLabel = sidebarOpen ? 'Hide Captured Requests' : 'Show Captured Requests'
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
          className="sticky top-0 flex h-screen w-8 shrink-0 flex-col items-center gap-0.5 border-r bg-muted py-1"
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
                <span className="absolute top-0.5 right-0.5 size-1.5 bg-destructive" />
              )}
            </Button>
          </Tooltip>
          <span id="console-errors" hidden>
            {plural(errorCount, 'error')}
          </span>
          <Tooltip label="Match Patterns">
            <Button
              variant="icon"
              aria-label="Match Patterns"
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
              onClear={() => send({ type: 'DELETE_CAPTURED_REQUESTS' })}
              onPaste={() => setPasting(true)}
            />
            <Tabs.Root
              value={sidebarTab}
              onValueChange={(value) => {
                setSidebarTab(value)
                showList()
              }}
            >
              <Tabs.List className={TAB_STRIP}>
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
                  selectedId={page?.id ?? current?.id}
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
                  onDismiss={dismissFailure}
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
                        onDelete={() => send({ type: 'DELETE_RECORDING', id: timeline.id })}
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
                        selectedId={viewedAt >= 0 ? openId : current?.id}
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
              className="mb-3 flex items-center gap-2 border border-destructive px-3 py-2"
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
              onForget={(ids) => send({ type: 'FORGET_PENDING_RESTORE', ids })}
            />
          )}
          {view === 'console' ? (
            <ConsolePage
              buffer={consoleBuffer}
              blocked={!tabId || Boolean(tabUrl?.startsWith('chrome://'))}
              onBack={() => setView('details')}
              onClear={() => send({ type: 'CLEAR_CONSOLE' })}
            />
          ) : view === 'match-patterns' ? (
            <MatchPatternsPage onBack={() => setView('details')} />
          ) : view === 'settings' ? (
            <SettingsPage onBack={() => setView('details')} />
          ) : page ? (
            <PageVisitView page={page} />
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
        <Button variant="primary" className="mt-4" onClick={onPaste}>
          <ClipboardPaste aria-hidden />
          Paste payload
        </Button>
      </EmptyState>
    ) : (
      <EmptyState icon={Filter} title="Tracer isn't capturing">
        Add a Match Pattern to start capturing requests on this tab.
        <Button variant="primary" className="mt-4" onClick={onOpenMatchPatterns}>
          Open Match Patterns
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
