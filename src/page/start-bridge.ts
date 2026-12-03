// Runs in the ISOLATED world beside the page-hook (SOURCE §4.2, §5.2). Opens the private
// channel only once the background confirms the tab is monitored, and size-checks what
// the page-hook reports before relaying it.
import {
  type IsTabMonitored,
  PAGE_HOOK_INIT,
  type PageHookInit,
  type PageRequestObserved,
  type PatternsChanged,
  type TabMonitoringMessage,
  withinBridgeLimits,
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

  function relay(message: unknown) {
    try {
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
