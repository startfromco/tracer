import { firstMatch } from '../domain/match'
import { type BackgroundMessage, tabIdFromPortName } from '../domain/messages'
import { putCapturedRequest } from '../storage/db'
import { onActivePatternsChanged, readActivePatterns } from '../storage/match-patterns'

const PANEL_PATH = 'src/sidepanel/index.html'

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

  async function capture(details: chrome.webRequest.OnBeforeRequestDetails) {
    const ports = monitored.get(details.tabId)
    const matchedPattern = ports && firstMatch(details.url, patterns)
    if (!ports || !matchedPattern) return
    const id = crypto.randomUUID()
    await putCapturedRequest({
      id,
      tabId: details.tabId,
      method: details.method,
      url: details.url,
      query: new URL(details.url).search.slice(1),
      sentAt: details.timeStamp,
      matchedPattern,
    })
    const message: BackgroundMessage = { type: 'REQUEST_CAPTURED', id }
    for (const port of ports) port.postMessage(message)
  }

  const onBeforeRequest = (details: chrome.webRequest.OnBeforeRequestDetails): undefined => {
    void capture(details)
  }
  const onSendHeaders = (_: chrome.webRequest.OnSendHeadersDetails) => {}
  const onCompleted = (_: chrome.webRequest.OnCompletedDetails) => {}
  const onErrorOccurred = (_: chrome.webRequest.OnErrorOccurredDetails) => {}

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
  }

  chrome.runtime.onConnect.addListener((port) => {
    const tabId = tabIdFromPortName(port.name)
    if (tabId === undefined) return
    if (!isExtensionPage(port.sender)) return port.disconnect()
    if (monitored.size === 0) observeWebRequests()
    monitored.set(tabId, (monitored.get(tabId) ?? new Set()).add(port))
    port.onDisconnect.addListener(() => {
      const ports = monitored.get(tabId)
      ports?.delete(port)
      if (ports?.size === 0) monitored.delete(tabId)
      if (monitored.size === 0) stopObservingWebRequests()
    })
  })
}

// A content script of this extension shares its id but reports the page's URL.
function isExtensionPage(sender: chrome.runtime.MessageSender | undefined): boolean {
  return sender?.id === chrome.runtime.id && !!sender.url?.startsWith(chrome.runtime.getURL(''))
}
