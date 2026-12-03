import type { CapturedRequest } from '../domain/captured-request'
import { firstMatch } from '../domain/match'
import { type BackgroundMessage, tabIdFromPortName } from '../domain/messages'
import {
  isPageRequestObserved,
  type PageRequestObserved,
  type TabMonitoringMessage,
} from '../domain/page-messages'
import bridgePath from '../page/bridge.ts?script'
import pageHookPath from '../page/page-hook.ts?script'
import { putCapturedRequest } from '../storage/db'
import { onActivePatternsChanged, readActivePatterns } from '../storage/match-patterns'

const PANEL_PATH = 'src/sidepanel/index.html'

const PAGE_SCRIPTS = [
  { id: 'tracer-page-hook', js: [pageHookPath], world: 'MAIN' },
  { id: 'tracer-bridge', js: [bridgePath], world: 'ISOLATED' },
] as const

export interface BackgroundOptions {
  /** Receives every checked page-hook observation from a monitored tab (the correlator's input). */
  onPageRequest?: (tabId: number, observation: PageRequestObserved) => void
}

/** Registers every listener synchronously, so a restarted service worker still hears its wake-up event. */
export function startBackground({ onPageRequest }: BackgroundOptions = {}): void {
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

  // Requests seen by onBeforeRequest that have not completed or failed yet, by requestId.
  const pending = new Map<string, CapturedRequest>()

  const onBeforeRequest = (details: chrome.webRequest.OnBeforeRequestDetails): undefined => {
    // A redirect hop reuses the requestId; keep the original request.
    if (!monitored.has(details.tabId) || pending.has(details.requestId)) return
    const matchedPattern = firstMatch(details.url, patterns)
    if (!matchedPattern) return
    pending.set(details.requestId, {
      id: crypto.randomUUID(),
      tabId: details.tabId,
      method: details.method,
      url: details.url,
      query: new URL(details.url).search.slice(1),
      sentAt: details.timeStamp,
      matchedPattern,
      resourceType: details.type,
      initiator: details.initiator,
      requestBody: bodyText(details.requestBody),
    })
  }
  const onSendHeaders = (details: chrome.webRequest.OnSendHeadersDetails) => {
    const request = pending.get(details.requestId)
    if (request) request.requestHeaders = details.requestHeaders
  }
  const onCompleted = (details: chrome.webRequest.OnCompletedDetails) =>
    finish(details.requestId, {
      statusCode: details.statusCode,
      statusLine: details.statusLine,
      responseHeaders: details.responseHeaders,
    })
  const onErrorOccurred = (details: chrome.webRequest.OnErrorOccurredDetails) =>
    finish(details.requestId, { error: details.error })

  async function finish(requestId: string, outcome: Partial<CapturedRequest>) {
    const request = pending.get(requestId)
    if (!request) return
    pending.delete(requestId)
    await putCapturedRequest({ ...request, ...outcome })
    const message: BackgroundMessage = { type: 'REQUEST_CAPTURED', id: request.id }
    for (const port of monitored.get(request.tabId) ?? []) port.postMessage(message)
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
    pending.clear()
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
    else if (monitored.has(tabId) && isPageRequestObserved(message)) onPageRequest?.(tabId, message)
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
