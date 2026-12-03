import type { CapturedRequest } from '../domain/captured-request'
import { createCorrelator } from '../domain/correlator'
import { firstMatch } from '../domain/match'
import { type BackgroundMessage, type PanelMessage, tabIdFromPortName } from '../domain/messages'
import { isPageRequestObserved, type TabMonitoringMessage } from '../domain/page-messages'
import bridgePath from '../page/bridge.ts?script'
import pageHookPath from '../page/page-hook.ts?script'
import { putCapturedRequest } from '../storage/db'
import { onActivePatternsChanged, readActivePatterns } from '../storage/match-patterns'

const PANEL_PATH = 'src/sidepanel/index.html'

const PAGE_SCRIPTS = [
  { id: 'tracer-page-hook', js: [pageHookPath], world: 'MAIN' },
  { id: 'tracer-bridge', js: [bridgePath], world: 'ISOLATED' },
] as const

/** Registers every listener synchronously, so a restarted service worker still hears its wake-up event. */
export function startBackground(): void {
  const monitored = new Map<number, Set<chrome.runtime.Port>>()
  let patterns: string[] = []
  let patternsChanged = false
  onActivePatternsChanged((next) => {
    patterns = next
    patternsChanged = true
  })
  readActivePatterns().then((initial) => {
    if (!patternsChanged) patterns = initial
  })

  const disableGlobally = () => {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false })
    chrome.sidePanel.setOptions({ enabled: false })
  }
  chrome.runtime.onInstalled.addListener(disableGlobally)
  chrome.runtime.onStartup.addListener(disableGlobally)

  chrome.action.onClicked.addListener((tab) => {
    if (tab.id === undefined) return
    // open() must run in this turn to keep the user gesture; awaiting setOptions loses it (#4).
    chrome.sidePanel.setOptions({
      tabId: tab.id,
      path: `${PANEL_PATH}?tabId=${tab.id}`,
      enabled: true,
    })
    chrome.sidePanel
      .open({ tabId: tab.id })
      .catch((err) => console.error('sidePanel.open failed', err))
  })

  // Timers are looked up per call so tests can swap in fake time after start.
  const correlator = createCorrelator(
    save,
    {
      setTimeout: (callback, ms) => setTimeout(callback, ms),
      clearTimeout: (handle) => clearTimeout(handle),
    },
    track,
  )

  // In-flight Requests live only here, never in IndexedDB (SOURCE.md §5.4).
  const inFlight = new Map<string, CapturedRequest>()
  const tell = (tabId: number, message: BackgroundMessage) => {
    for (const port of monitored.get(tabId) ?? []) port.postMessage(message)
  }
  const inFlightChanged = (tabId: number): BackgroundMessage => ({
    type: 'IN_FLIGHT_CHANGED',
    requests: [...inFlight.values()].filter((request) => request.tabId === tabId),
  })
  function track(request: CapturedRequest) {
    inFlight.set(request.id, request)
    tell(request.tabId, inFlightChanged(request.tabId))
  }
  function untrack(request: CapturedRequest) {
    if (inFlight.delete(request.id)) tell(request.tabId, inFlightChanged(request.tabId))
  }

  const onBeforeRequest = (details: chrome.webRequest.OnBeforeRequestDetails): undefined => {
    if (!monitored.has(details.tabId)) return
    const matchedPattern = firstMatch(details.url, patterns)
    if (!matchedPattern) return
    correlator.webRequestStarted({
      requestId: details.requestId,
      tabId: details.tabId,
      method: details.method,
      url: details.url,
      sentAt: details.timeStamp,
      matchedPattern,
      resourceType: details.type,
      requestBody: bodyText(details.requestBody),
    })
  }
  const onSendHeaders = (details: chrome.webRequest.OnSendHeadersDetails) =>
    correlator.webRequestHeaders(details.requestId, details.requestHeaders ?? [])
  const onCompleted = (details: chrome.webRequest.OnCompletedDetails) =>
    correlator.webRequestSettled(details.requestId, {
      statusCode: details.statusCode,
      statusLine: details.statusLine,
      responseHeaders: details.responseHeaders,
    })
  const onErrorOccurred = (details: chrome.webRequest.OnErrorOccurredDetails) =>
    correlator.webRequestSettled(details.requestId, { error: details.error })

  async function save(request: CapturedRequest) {
    await putCapturedRequest(request)
    // Announced before the in-flight copy goes, so a panel swaps it in place.
    tell(request.tabId, { type: 'REQUEST_CAPTURED', id: request.id })
    untrack(request)
  }

  // No `types` in the filter: every resource type and method is observed.
  const ALL = { urls: ['<all_urls>'] }
  function observeWebRequests() {
    chrome.webRequest.onBeforeRequest.addListener(onBeforeRequest, ALL, ['requestBody'])
    chrome.webRequest.onSendHeaders.addListener(onSendHeaders, ALL, [
      'requestHeaders',
      'extraHeaders',
    ])
    chrome.webRequest.onCompleted.addListener(onCompleted, ALL, ['responseHeaders', 'extraHeaders'])
    chrome.webRequest.onErrorOccurred.addListener(onErrorOccurred, ALL)
  }
  function stopObservingWebRequests() {
    chrome.webRequest.onBeforeRequest.removeListener(onBeforeRequest)
    chrome.webRequest.onSendHeaders.removeListener(onSendHeaders)
    chrome.webRequest.onCompleted.removeListener(onCompleted)
    chrome.webRequest.onErrorOccurred.removeListener(onErrorOccurred)
    // Their completion events will never arrive.
    correlator.clear()
    inFlight.clear()
  }

  // Serialised so an unregister never races a register of the same ids.
  let pageScripts = Promise.resolve()
  const queuePageScripts = (change: () => Promise<void>) => {
    pageScripts = pageScripts.then(change).catch((err) => console.error('page scripts', err))
  }

  chrome.runtime.onConnect.addListener((port) => {
    const tabId = tabIdFromPortName(port.name)
    if (tabId === undefined) return
    if (!isExtensionPage(port.sender)) return port.disconnect()
    if (monitored.size === 0) {
      observeWebRequests()
      queuePageScripts(() =>
        chrome.scripting.registerContentScripts(
          PAGE_SCRIPTS.map((script) => ({
            ...script,
            js: [...script.js],
            matches: ['<all_urls>'],
            allFrames: true,
            matchOriginAsFallback: true,
            runAt: 'document_start',
            persistAcrossSessions: false,
          })),
        ),
      )
    }
    if (!monitored.has(tabId)) void startMonitoringTab(tabId)
    monitored.set(tabId, (monitored.get(tabId) ?? new Set()).add(port))
    port.onMessage.addListener((message: PanelMessage) => {
      if (message.type === 'LIST_IN_FLIGHT') port.postMessage(inFlightChanged(tabId))
    })
    port.onDisconnect.addListener(() => {
      const ports = monitored.get(tabId)
      ports?.delete(port)
      if (ports?.size === 0) {
        monitored.delete(tabId)
        tellTab(tabId, { type: 'TAB_MONITORING_STOPPED' })
      }
      if (monitored.size === 0) {
        stopObservingWebRequests()
        queuePageScripts(() =>
          chrome.scripting.unregisterContentScripts({ ids: PAGE_SCRIPTS.map(({ id }) => id) }),
        )
      }
    })
  })

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const tabId = sender.tab?.id
    if (sender.id !== chrome.runtime.id || tabId === undefined) return
    if (message?.type === 'IS_TAB_MONITORED') sendResponse(monitored.has(tabId))
    else if (monitored.has(tabId) && isPageRequestObserved(message)) {
      // The page-hook filters too, but it runs in the page and is not trusted.
      const matchedPattern = firstMatch(message.url, patterns)
      if (matchedPattern) correlator.pageObserved(tabId, message, matchedPattern)
    }
  })
}

/** Hooks documents already open in the tab (registration covers only new ones), then wakes their bridges. */
async function startMonitoringTab(tabId: number) {
  // Restricted pages (chrome://, the Web Store) reject injection; that is expected.
  for (const { js, world } of PAGE_SCRIPTS) {
    await chrome.scripting
      .executeScript({
        target: { tabId, allFrames: true },
        files: [...js],
        world,
        injectImmediately: true,
      })
      .catch(() => {})
  }
  tellTab(tabId, { type: 'TAB_MONITORING_STARTED' })
}

function tellTab(tabId: number, message: TabMonitoringMessage) {
  chrome.tabs.sendMessage(tabId, message).catch(() => {})
}

// A content script of this extension shares its id but reports the page's URL.
function isExtensionPage(sender: chrome.runtime.MessageSender | undefined): boolean {
  return sender?.id === chrome.runtime.id && !!sender.url?.startsWith(chrome.runtime.getURL(''))
}

const MAX_RAW_BODY_BYTES = 256 * 1024

function bodyText(body: chrome.webRequest.OnBeforeRequestDetails['requestBody']) {
  if (body?.formData) {
    const fields = Object.entries(body.formData).flatMap(([key, values]) =>
      values.map((value) => [
        key,
        typeof value === 'string' ? value : new TextDecoder().decode(value),
      ]),
    )
    return new URLSearchParams(fields).toString()
  }
  // Parts given as a `file` path have no bytes to read.
  const parts = (body?.raw ?? []).flatMap((part) =>
    part.bytes ? [new Uint8Array(part.bytes)] : [],
  )
  if (parts.length === 0) return undefined
  const bytes = new Uint8Array(parts.reduce((size, part) => size + part.length, 0))
  let offset = 0
  for (const part of parts) {
    bytes.set(part, offset)
    offset += part.length
  }
  return new TextDecoder().decode(bytes.subarray(0, MAX_RAW_BODY_BYTES))
}
