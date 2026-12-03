import { afterEach, expect, test, vi } from 'vitest'
import { PAGE_HOOK_INIT, type PageRequestObserved } from '../domain/page-messages'
import { installPageHook } from './install-page-hook'

const PAGE_URL = 'https://site.com/page'
const ports: MessagePort[] = []
afterEach(() => {
  for (const port of ports.splice(0)) port.close()
})

/** Just the parts of a window the page-hook patches. */
function fakePage() {
  const page = Object.assign(new EventTarget(), {
    location: { href: PAGE_URL },
    navigator: { sendBeacon: vi.fn((_url: string, _data?: BodyInit | null) => true) },
  })
  installPageHook(page as unknown as Window & typeof globalThis)
  return page
}

// Lets body reads and MessagePort deliveries finish.
const settled = () => new Promise((resolve) => setTimeout(resolve, 20))

/** Plays the bridge: hands the page-hook its private port and collects what it posts. */
function connect(page: EventTarget, patterns: string[]) {
  const channel = new MessageChannel()
  ports.push(channel.port1, channel.port2)
  const received: PageRequestObserved[] = []
  channel.port1.onmessage = (event) => received.push(event.data)
  const init = Object.assign(new Event('message'), {
    data: { type: PAGE_HOOK_INIT, patterns },
    ports: [channel.port2],
  })
  page.dispatchEvent(init)
  return { received, port: channel.port1 }
}

test('a matching Blob sendBeacon is reported with its body; others are not', async () => {
  const page = fakePage()
  page.navigator.sendBeacon('/g/collect?before', 'x')
  const { received } = connect(page, ['g/collect'])
  expect(page.navigator.sendBeacon('/g/collect?v=2', new Blob(['en=page_view']))).toBe(true)
  page.navigator.sendBeacon('/other', 'y')
  await settled()
  expect(received).toHaveLength(1)
  expect(received[0]).toEqual({
    type: 'PAGE_REQUEST_OBSERVED',
    hookId: expect.any(String),
    via: 'sendBeacon',
    method: 'POST',
    url: 'https://site.com/g/collect?v=2',
    requestHeaders: {},
    requestBody: 'en=page_view',
    sentAt: expect.any(Number),
    sourceUrl: PAGE_URL,
  })
})
