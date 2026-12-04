// Runs in the ISOLATED world beside the page-hook (SOURCE §4.2, §5.2). Opens the private
// channel only once the background confirms the tab is monitored, and size-checks what
// the page-hook reports before relaying it. A Console Entry's page URL is read here, from location.
import {
  type ConsoleObserved,
  type HistoryPushed,
  type IsTabMonitored,
  PAGE_HOOK_INIT,
  type PageHookInit,
  type PageRequestObserved,
  type PatternsChanged,
  type RouteChanged,
  type TabMonitoringMessage,
  withinBridgeLimits,
  withinConsoleLimits,
} from '../domain/page-messages'
import { onActivePatternsChanged, readActivePatterns } from '../storage/match-patterns'

const GUARD = Symbol.for('tracer.bridge')

export function startBridge(page: Window): void {
  if (GUARD in page) return
  Object.defineProperty(page, GUARD, { value: true })

  let port: MessagePort | undefined
  let active = false
  let patterns = readActivePatterns()
  onActivePatternsChanged((next) => {
    patterns = Promise.resolve(next)
    if (active) tellHook(next)
  })

  const tellHook = (next: string[]) =>
    port?.postMessage({ type: 'PATTERNS_CHANGED', patterns: next } satisfies PatternsChanged)

  async function activate() {
    if (active) return
    active = true
    const current = await patterns
    if (!active) return // stopped while reading patterns
    reportRoute(Date.now())
    if (port) return tellHook(current)
    const channel = new MessageChannel()
    port = channel.port1
    port.onmessage = (event: MessageEvent) => relay(event.data)
    const init: PageHookInit = { type: PAGE_HOOK_INIT, patterns: current }
    page.postMessage(init, '*', [channel.port2])
  }

  function silence() {
    active = false
    tellHook([])
  }

  // The URL always comes from location here, never from the page (SOURCE §4.2).
  function reportRoute(at: number) {
    if (!active) return
    const route: RouteChanged = { type: 'ROUTE_CHANGED', url: page.location.href, at }
    chrome.runtime.sendMessage(route).catch(() => {})
  }
  for (const event of ['popstate', 'hashchange'])
    page.addEventListener(event, () => reportRoute(Date.now()))

  function relay(message: unknown) {
    try {
      const { type, at } = message as HistoryPushed
      // The page-hook's time is kept: the port delivers later than requests the page sends next.
      if (type === 'HISTORY_PUSHED')
        return reportRoute(Number.isFinite(at) ? Math.min(at, Date.now()) : Date.now())
      if (type === 'CONSOLE_OBSERVED') {
        if (active && withinConsoleLimits(message as ConsoleObserved)) {
          const entry: ConsoleObserved = {
            ...(message as ConsoleObserved),
            pageUrl: page.location.href,
          }
          chrome.runtime.sendMessage(entry).catch(() => {})
        }
        return
      }
      if (active && withinBridgeLimits(message as PageRequestObserved)) {
        chrome.runtime.sendMessage(message).catch(() => {})
      }
    } catch {}
  }

  chrome.runtime.onMessage.addListener((message: TabMonitoringMessage) => {
    if (message?.type === 'TAB_MONITORING_STARTED') void activate()
    if (message?.type === 'TAB_MONITORING_STOPPED') silence()
  })
  chrome.runtime
    .sendMessage({ type: 'IS_TAB_MONITORED' } satisfies IsTabMonitored)
    .then((monitored) => {
      if (monitored === true) return activate()
    })
    .catch(() => {})
}
