// Runs in the page's MAIN world (SOURCE §5.2 channel 2). Stays dormant until the bridge
// hands it a private port, and must never throw, log or change a page request (ADR-0002).
import {
  PAGE_HOOK_INIT,
  type PageChannel,
  type PageHookInit,
  type PageRequestObserved,
  type PatternsChanged,
} from '../domain/page-messages'

type Page = Window & typeof globalThis
type Observation = Omit<PageRequestObserved, 'type' | 'hookId' | 'sentAt' | 'sourceUrl'>

export function installPageHook(page: Page): void {
  let port: MessagePort | undefined
  let patterns: string[] = []
  let nextId = 0

  page.addEventListener('message', function onInit(event: MessageEvent) {
    const data = event.data as PageHookInit | undefined
    if (data?.type !== PAGE_HOOK_INIT || event.ports?.length !== 1) return
    event.stopImmediatePropagation()
    page.removeEventListener('message', onInit)
    patterns = data.patterns
    port = event.ports[0]
    port.onmessage = (message: MessageEvent<PatternsChanged>) => {
      patterns = message.data.patterns
    }
  })

  /** The absolute URL if the hook is connected and it matches a pattern; else undefined. */
  function watched(url: string | URL): string | undefined {
    if (!port) return
    const absolute = new URL(String(url), page.location.href).href
    return patterns.some((pattern) => absolute.includes(pattern)) ? absolute : undefined
  }

  function post(via: PageChannel, observation: Omit<Observation, 'via'>, sentAt: number) {
    port?.postMessage({
      type: 'PAGE_REQUEST_OBSERVED',
      hookId: `${via}-${sentAt}-${nextId++}`,
      via,
      ...observation,
      sentAt,
      sourceUrl: page.location.href,
    } satisfies PageRequestObserved)
  }

  const { navigator } = page
  const sendBeacon = navigator.sendBeacon
  navigator.sendBeacon = function (url, data) {
    const result = sendBeacon.call(this, url, data)
    attempt(async () => {
      const sentAt = Date.now()
      const absolute = watched(url)
      if (!absolute) return
      const requestBody = await bodyToText(data)
      post('sendBeacon', { method: 'POST', url: absolute, requestHeaders: {}, requestBody }, sentAt)
    })
    return result
  }
}

/** Runs `work`, swallowing every error so the page never sees one from Tracer. */
function attempt(work: () => Promise<void>) {
  try {
    work().catch(() => {})
  } catch {}
}

async function bodyToText(body: unknown): Promise<string | undefined> {
  if (body == null || body instanceof ReadableStream) return
  if (typeof body === 'string') return body
  if (body instanceof URLSearchParams) return body.toString()
  if (body instanceof FormData) {
    const fields = [...body].map(([key, value]) => [
      key,
      typeof value === 'string' ? value : '[file]',
    ])
    return new URLSearchParams(fields).toString()
  }
  if (body instanceof Blob) return body.text()
  // Tag check, not instanceof: the buffer may come from another frame's realm.
  if (Object.prototype.toString.call(body) === '[object ArrayBuffer]')
    return new TextDecoder().decode(body as ArrayBuffer)
  if (ArrayBuffer.isView(body)) {
    return new TextDecoder().decode(new Uint8Array(body.buffer, body.byteOffset, body.byteLength))
  }
  if (body instanceof Document) return new XMLSerializer().serializeToString(body)
  return JSON.stringify(body)
}
