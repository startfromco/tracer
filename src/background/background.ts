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
      chrome.webRequest.onBeforeRequest.addListener(onBeforeRequest, { urls: ['<all_urls>'] })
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
        chrome.webRequest.onBeforeRequest.removeListener(onBeforeRequest)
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
