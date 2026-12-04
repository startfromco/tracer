// Hand-written fakes for the slice of the chrome.* API Tracer uses. Install with
// `installFakeChrome()` in a test; each call returns a fresh, isolated fake.
import { vi } from 'vitest'

// biome-ignore lint/suspicious/noExplicitAny: listeners take whatever their event passes
type Listener = (...args: any[]) => unknown

export class FakeEvent<L extends Listener = Listener> {
  readonly listeners = new Set<L>()
  addListener = (listener: L) => void this.listeners.add(listener)
  removeListener = (listener: L) => void this.listeners.delete(listener)
  hasListener = (listener: L) => this.listeners.has(listener)
  hasListeners = () => this.listeners.size > 0
  /** Calls every listener; returns their results so a test can await async ones. */
  dispatch = (...args: Parameters<L>) => [...this.listeners].map((l) => l(...args))
}

export const EXTENSION_ID = 'tracer-test-id'
export const EXTENSION_ORIGIN = `chrome-extension://${EXTENSION_ID}/`

/** One end of a `chrome.runtime.Port`; `peer` is the other end. */
export class FakePort {
  readonly onMessage = new FakeEvent()
  readonly onDisconnect = new FakeEvent()
  readonly sent: unknown[] = []
  peer!: FakePort
  connected = true
  constructor(
    readonly name: string,
    readonly sender?: chrome.runtime.MessageSender,
  ) {}
  postMessage = (message: unknown) => {
    this.sent.push(message)
    this.peer.onMessage.dispatch(message, this.peer)
  }
  disconnect = () => {
    if (!this.connected) return
    this.connected = this.peer.connected = false
    this.peer.onDisconnect.dispatch(this.peer)
  }
}

/** The first bytes of an 800×2000 PNG, base64 as `Page.captureScreenshot` returns it. */
export const FAKE_PNG = btoa(
  String.fromCharCode(
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52],
    ...[0, 0, 0x03, 0x20, 0, 0, 0x07, 0xd0, 8, 6, 0, 0, 0],
  ),
)

export function installFakeChrome() {
  const onChanged = new FakeEvent()

  /** A `chrome.storage` area that reports its writes through the shared onChanged. */
  function area(name: 'local' | 'session') {
    const store: Record<string, unknown> = {}
    return {
      // Copies in and out, as Chrome serialises what it stores.
      get: vi.fn(async (key: string) =>
        key in store ? { [key]: structuredClone(store[key]) } : {},
      ),
      set: vi.fn(async (items: Record<string, unknown>) => {
        const changes: Record<string, chrome.storage.StorageChange> = {}
        for (const [key, newValue] of Object.entries(items)) {
          changes[key] = { oldValue: store[key], newValue }
          store[key] = structuredClone(newValue)
        }
        onChanged.dispatch(changes, name)
      }),
      remove: vi.fn(async (key: string) => {
        if (!(key in store)) return
        const changes = { [key]: { oldValue: store[key] } }
        delete store[key]
        onChanged.dispatch(changes, name)
      }),
    }
  }
  const onConnect = new FakeEvent()

  /** Connects to the background as `sender` would; returns the caller's end. */
  function connect(name: string, sender: chrome.runtime.MessageSender = panelSender()) {
    const caller = new FakePort(name)
    const background = new FakePort(name, sender)
    caller.peer = background
    background.peer = caller
    onConnect.dispatch(background)
    return caller
  }

  const setEnabled = vi.fn(async (_id: string, _enabled: boolean) => {})
  const fake = {
    action: {
      onClicked: new FakeEvent(),
      setBadgeText: vi.fn(async (_: chrome.action.BadgeTextDetails) => {}),
    },
    debugger: {
      attach: vi.fn(async (_target: chrome.debugger.Debuggee, _version: string) => {}),
      detach: vi.fn(async (_target: chrome.debugger.Debuggee) => {}),
      sendCommand: vi.fn(
        async (_target: chrome.debugger.Debuggee, _method: string, _params?: object) =>
          ({ data: FAKE_PNG }) as object | undefined,
      ),
      onDetach: new FakeEvent(),
      onEvent: new FakeEvent(),
    },
    management: {
      getAll: vi.fn(async (): Promise<chrome.management.ExtensionInfo[]> => []),
      setEnabled,
      /** Enabled as the last setEnabled for `id` that succeeded left it; enabled if none did. */
      get: vi.fn(async (id: string): Promise<chrome.management.ExtensionInfo> => {
        const { calls, settledResults } = setEnabled.mock
        let enabled = true
        calls.forEach(([called, to], at) => {
          if (called === id && settledResults[at]?.type === 'fulfilled') enabled = to
        })
        return { id, name: `Extension ${id}`, enabled } as chrome.management.ExtensionInfo
      }),
    },
    contentSettings: {
      notifications: {
        set: vi.fn(async (_: chrome.contentSettings.ContentSettingSetParams<string>) => {}),
        clear: vi.fn(async (_: chrome.contentSettings.ContentSettingClearParams) => {}),
      },
    },
    permissions: {
      contains: vi.fn(async (_: chrome.permissions.Permissions) => true),
      request: vi.fn(async (_: chrome.permissions.Permissions) => true),
      onAdded: new FakeEvent<(permissions: chrome.permissions.Permissions) => void>(),
      onRemoved: new FakeEvent<(permissions: chrome.permissions.Permissions) => void>(),
    },
    sidePanel: {
      setPanelBehavior: vi.fn(async (_: chrome.sidePanel.PanelBehavior) => {}),
      setOptions: vi.fn(async (_: chrome.sidePanel.PanelOptions) => {}),
      open: vi.fn(async (_: chrome.sidePanel.OpenOptions) => {}),
    },
    runtime: {
      id: EXTENSION_ID,
      getURL: (path: string) => EXTENSION_ORIGIN + path.replace(/^\//, ''),
      onInstalled: new FakeEvent(),
      onStartup: new FakeEvent(),
      onConnect,
      connect: vi.fn(({ name }: { name: string }) => connect(name)),
      onMessage: new FakeEvent(),
      sendMessage: vi.fn(async (_message: unknown): Promise<unknown> => undefined),
    },
    tabs: {
      sendMessage: vi.fn(async (_tabId: number, _message: unknown) => {}),
      get: vi.fn(
        async (tabId: number): Promise<chrome.tabs.Tab> =>
          ({
            id: tabId,
            url: 'https://shop.example.com/cart',
            active: true,
            windowId: 1,
          }) as chrome.tabs.Tab,
      ),
      captureVisibleTab: vi.fn(
        async (_windowId: number, _options: chrome.extensionTypes.ImageDetails) =>
          `data:image/png;base64,${FAKE_PNG}`,
      ),
      create: vi.fn(async (_: chrome.tabs.CreateProperties) => ({}) as chrome.tabs.Tab),
      onUpdated: new FakeEvent(),
      onRemoved: new FakeEvent(),
    },
    scripting: {
      registerContentScripts: vi.fn(async (_: chrome.scripting.RegisteredContentScript[]) => {}),
      unregisterContentScripts: vi.fn(async (_?: chrome.scripting.ContentScriptFilter) => {}),
      executeScript: vi.fn(async (_: chrome.scripting.ScriptInjection<unknown[], unknown>) => []),
    },
    storage: { onChanged, local: area('local'), session: area('session') },
    webRequest: {
      onBeforeRequest: new FakeEvent(),
      onSendHeaders: new FakeEvent(),
      onCompleted: new FakeEvent(),
      onErrorOccurred: new FakeEvent(),
    },
  }
  vi.stubGlobal('chrome', fake)
  return { chrome: fake, connect }
}

export function panelSender(): chrome.runtime.MessageSender {
  return { id: EXTENSION_ID, url: `${EXTENSION_ORIGIN}src/sidepanel/index.html?tabId=1` }
}
