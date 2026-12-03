import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import { manualPaste } from '../domain/manual-paste'
import { RequestDetails } from './RequestDetails'
import { TooltipProvider } from './ui/tooltip'

const writeText = vi.fn(() => Promise.resolve())

beforeEach(() => {
  writeText.mockClear()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

const SENT_AT = Date.UTC(2026, 10, 19, 11, 43, 37)
const time = new Date(SENT_AT).toLocaleTimeString()

const captured = (overrides: Partial<CapturedRequest>): CapturedRequest => ({
  id: 'r1',
  tabId: 3,
  method: 'GET',
  url: 'https://www.google-analytics.com/g/collect?v=2&en=page_view&dl=x',
  query: 'v=2&en=page_view&dl=x',
  sentAt: SENT_AT,
  matchedPattern: 'g/collect',
  resourceType: 'ping',
  initiator: 'https://shop.example.com',
  ...overrides,
})

const show = (
  request: CapturedRequest,
  steps: { onPrevious?: () => void; onNext?: () => void } = {},
) =>
  render(
    <TooltipProvider>
      <RequestDetails request={request} {...steps} />
    </TooltipProvider>,
  )

const heading = () => screen.getByRole('heading', { level: 1 })

test('a single Hit is titled by its event name in mono, with a summary line', () => {
  show(captured({}))
  expect(heading().textContent).toBe('page_view')
  expect(heading().classList).toContain('font-mono')
  expect(screen.getByText(`GA4 · 3 parameters · ${time} · shop.example.com`)).toBeDefined()
})

test('a batch is titled by its first event and a count, with every name in a tooltip', async () => {
  show(
    captured({
      method: 'POST',
      url: 'https://www.google-analytics.com/g/collect?v=2',
      query: 'v=2',
      requestBody: 'en=page_view&a=1\nen=scroll\nen=click',
    }),
  )
  expect(heading().textContent).toBe('page_view +2')
  expect(screen.getByText(`GA4 · 3 hits · 7 parameters · ${time} · shop.example.com`)).toBeDefined()
  fireEvent.focus(screen.getByText('page_view +2'))
  expect((await screen.findByRole('tooltip')).textContent).toBe('page_view, scroll, click')
})

test('an API Call is titled by its URL path and counts its parameters', () => {
  const api = { url: 'https://api.example.com/v1/cart?id=7&x=1', query: 'id=7&x=1' }
  const { unmount } = show(captured(api))
  expect(heading().textContent).toBe('/v1/cart')
  expect(screen.getByText(`API call · 2 parameters · ${time} · shop.example.com`)).toBeDefined()
  unmount()
  show(captured({ ...api, method: 'POST', requestBody: '{"a":1,"b":[2],"c":{}}' }))
  expect(screen.getByText(`API call · 3 parameters · ${time} · shop.example.com`)).toBeDefined()
})

test('Previous and Next sit in the card header and are disabled without a request to step to', () => {
  const onNext = vi.fn()
  show(captured({}), { onNext })
  const previous = screen.getByRole('button', { name: 'Previous request' }) as HTMLButtonElement
  const next = screen.getByRole('button', { name: 'Next request' }) as HTMLButtonElement
  expect(previous.closest('header')).toBe(heading().closest('header'))
  expect(previous.disabled).toBe(true)
  expect(next.disabled).toBe(false)
  fireEvent.click(next)
  expect(onNext).toHaveBeenCalledOnce()
})

test('the metadata bar shows the method, the truncated URL with a tooltip, and Copy URL', async () => {
  const request = captured({})
  show(request)
  const bar = screen.getByRole('region', { name: 'Request metadata' })
  expect(within(bar).getByText('GET').classList).toContain('font-mono')
  const url = within(bar).getByText(request.url)
  expect(url.classList).toContain('truncate')
  expect(url.tabIndex).toBe(0)
  fireEvent.focus(url)
  expect((await screen.findByRole('tooltip')).textContent).toBe(request.url)
  fireEvent.click(within(bar).getByRole('button', { name: 'Copy URL' }))
  expect(writeText).toHaveBeenCalledWith(request.url)
})

test('the resource type and matched pattern show from 35rem; narrower they fold behind a toggle with the full URL', () => {
  const request = captured({})
  show(request)
  const type = screen.getByText('ping')
  const matched = screen.getByText('matched "g/collect"')
  const badges = type.parentElement as HTMLElement
  expect(matched.parentElement).toBe(badges)
  // jsdom has no layout, so check the Tailwind classes: hidden when narrow, shown from 35rem.
  expect(badges.classList).toContain('hidden')
  expect(badges.classList).toContain('min-[35rem]:flex')
  const toggle = screen.getByRole('button', { name: 'More request info' })
  expect(toggle.classList).toContain('min-[35rem]:hidden')
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByTestId('full-url')).toBeNull()

  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(badges.classList).not.toContain('hidden')
  const fullUrl = screen.getByTestId('full-url')
  expect(fullUrl.textContent).toBe(request.url)
  expect(fullUrl.classList).toContain('overflow-x-auto')
  expect(fullUrl.classList).toContain('min-[35rem]:hidden')
})

const selectedTab = () => screen.getByRole('tab', { selected: true }).textContent

test('every captured request shows the Payload, Headers and Response tabs', () => {
  show(captured({}))
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
    'Payload',
    'Headers',
    'Response',
  ])
})

test('an API call GET opens on Response, everything else on Payload, and a new selection resets the tab', () => {
  const apiGet = captured({ id: 'r2', url: 'https://api.example.com/v1/cart?id=7', query: 'id=7' })
  const { rerender } = show(apiGet)
  expect(selectedTab()).toBe('Response')
  const rerenderWith = (request: CapturedRequest) =>
    rerender(
      <TooltipProvider>
        <RequestDetails request={request} />
      </TooltipProvider>,
    )
  rerenderWith(captured({}))
  expect(selectedTab()).toBe('Payload')
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Headers' }))
  expect(selectedTab()).toBe('Headers')
  rerenderWith(captured({ ...apiGet, id: 'r3', method: 'POST' }))
  expect(selectedTab()).toBe('Payload')
  rerenderWith(apiGet)
  expect(selectedTab()).toBe('Response')
})

const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole('tab', { name }))

test('Headers lists request and response headers with counts, including Cookie and Set-Cookie', () => {
  show(
    captured({
      requestHeaders: [
        { name: 'Cookie', value: 's=1' },
        { name: 'User-Agent', value: 'Chrome' },
      ],
      statusCode: 204,
      responseHeaders: [{ name: 'Set-Cookie', value: 's=2' }],
    }),
  )
  openTab('Headers')
  const requestSection = screen.getByRole('region', { name: 'Request headers' })
  expect(within(requestSection).getByText('2')).toBeDefined()
  expect(within(requestSection).getByText('Cookie').classList).toContain('font-mono')
  expect(within(requestSection).getByText('s=1')).toBeDefined()
  expect(within(requestSection).getByText('Chrome')).toBeDefined()
  const responseSection = screen.getByRole('region', { name: 'Response headers' })
  expect(within(responseSection).getByText('1')).toBeDefined()
  expect(within(responseSection).getByText('Set-Cookie')).toBeDefined()
  fireEvent.click(within(responseSection).getByRole('button', { name: 'Copy Set-Cookie' }))
  expect(writeText).toHaveBeenCalledWith('s=2')
  expect(screen.queryByText(/Page-visible headers only/)).toBeNull()
})

test('headers seen only by the page-hook carry the page-visible notice', () => {
  show(captured({ requestHeaders: [], requestHeadersSource: 'pageHook', statusCode: 200 }))
  openTab('Headers')
  const requestSection = screen.getByRole('region', { name: 'Request headers' })
  expect(
    within(requestSection).getByText(
      'Page-visible headers only; browser-managed and CORS-hidden headers are unavailable.',
    ),
  ).toBeDefined()
  const responseSection = screen.getByRole('region', { name: 'Response headers' })
  expect(within(responseSection).queryByText(/Page-visible/)).toBeNull()
})

test('an In-flight Request shows a spinner and "Waiting for response…" in Response headers and the Response tab', () => {
  render(
    <TooltipProvider>
      <RequestDetails request={captured({})} inFlight />
    </TooltipProvider>,
  )
  openTab('Headers')
  const responseSection = screen.getByRole('region', { name: 'Response headers' })
  expect(within(responseSection).getByRole('status').textContent).toBe('Waiting for response…')
  openTab('Response')
  expect(screen.getByRole('status').textContent).toBe('Waiting for response…')
})

test.each([
  [204, 'HTTP/1.1 204 No Content', 'No Content', 'bg-accent'],
  [302, 'HTTP/1.1 302 Found', 'Found', 'bg-muted'],
  [404, 'HTTP/1.1 404 Not Found', 'Not Found', 'bg-destructive'],
  [503, 'HTTP/1.1 503 Service Unavailable', 'Service Unavailable', 'bg-destructive'],
])(
  'a %i response shows a status badge and the reason phrase from its status line',
  (statusCode, statusLine, reason, style) => {
    show(captured({ statusCode, statusLine }))
    openTab('Response')
    const badge = screen.getByText(String(statusCode))
    expect(badge.classList).toContain(style)
    expect(badge.nextSibling?.textContent).toBe(reason)
  },
)

test('a failed request shows a destructive Failed badge and the error in mono', () => {
  show(captured({ error: 'net::ERR_BLOCKED_BY_CLIENT' }))
  openTab('Response')
  expect(screen.getByText('Failed').classList).toContain('bg-destructive')
  expect(screen.getByText('net::ERR_BLOCKED_BY_CLIENT').classList).toContain('font-mono')
})

test('a response body shows in a code block that fills the tab, with Copy', () => {
  show(captured({ statusCode: 200, responseBody: '{"ok":true}' }))
  openTab('Response')
  const code = screen.getByText('"ok"').closest('pre') as HTMLElement
  expect(code.textContent).toBe('{\n  "ok": true\n}')
  expect(code.parentElement?.classList).toContain('flex-1')
  fireEvent.click(screen.getByRole('button', { name: 'Copy response body' }))
  expect(writeText).toHaveBeenCalledWith('{\n  "ok": true\n}')
  expect(screen.queryByText('Truncated to the first 100 KB.')).toBeNull()
})

test('a truncated body says so, and an empty body says "Empty body."', () => {
  const { unmount } = show(
    captured({ statusCode: 200, responseBody: 'abc', responseBodyTruncated: true }),
  )
  openTab('Response')
  expect(screen.getByText('abc')).toBeDefined()
  expect(screen.getByText('Truncated to the first 100 KB.')).toBeDefined()
  unmount()
  show(captured({ statusCode: 200, responseBody: '' }))
  openTab('Response')
  expect(screen.getByText('Empty body.')).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Copy response body' })).toBeNull()
})

test.each([
  ['ping', /beacon/i],
  ['image', /image pixel/i],
  ['xmlhttprequest', /not text, or the request was no-cors/],
  ['script', /only for fetch and XHR/],
])('a %s response without a body explains why', (resourceType, why) => {
  show(captured({ resourceType, statusCode: 200 }))
  openTab('Response')
  expect(screen.getByText(why)).toBeDefined()
})

test('with no response at all, a beacon is told apart from a request cut off by navigation', () => {
  const { unmount } = show(captured({ resourceType: 'ping' }))
  openTab('Response')
  expect(screen.getByText(/No response was recorded\. Beacons/)).toBeDefined()
  unmount()
  show(captured({ resourceType: 'xmlhttprequest' }))
  openTab('Response')
  expect(screen.getByText(/No response was recorded\. The page navigated away/)).toBeDefined()
})

test('a request aborted by navigation explains it was cut off instead of showing Failed', () => {
  const { unmount } = show(captured({ resourceType: 'xmlhttprequest', error: 'net::ERR_ABORTED' }))
  openTab('Response')
  expect(screen.getByText(/No response was recorded\. The page navigated away/)).toBeDefined()
  expect(screen.queryByText('Failed')).toBeNull()
  unmount()
  show(captured({ resourceType: 'ping', error: 'net::ERR_ABORTED' }))
  openTab('Response')
  expect(screen.getByText(/No response was recorded\. Beacons/)).toBeDefined()
})

const pasted = (text: string) => manualPaste(text, { id: 'p1', tabId: 3, sentAt: SENT_AT })

test('a Manual Paste shows the Payload only, with no tabs and no metadata bar', () => {
  show(pasted('en=page_view&dl=x&cid=1'))
  expect(screen.queryByRole('tablist')).toBeNull()
  expect(screen.queryByRole('region', { name: 'Request metadata' })).toBeNull()
  expect(screen.getByText('dl')).toBeDefined()
})

test('a Manual Paste is titled by its first event, and its summary says Pasted for the time', () => {
  show(pasted('en=page_view&dl=x&cid=1'))
  expect(heading().textContent).toBe('page_view')
  expect(screen.getByText('GA4 · 3 parameters · Pasted')).toBeDefined()
})

test('a Manual Paste with no URL or event is titled Pasted payload in sans-serif', () => {
  show(pasted('{"a": 1}'))
  expect(heading().textContent).toBe('Pasted payload')
  expect(heading().classList).not.toContain('font-mono')
  expect(screen.getByText('API call · 1 parameters · Pasted')).toBeDefined()
})

test('a pasted URL no Vendor recognises is still decoded from its keys', () => {
  show(pasted('https://proxy.test/track?en=page_view&dl=x&cid=1'))
  expect(heading().textContent).toBe('page_view')
})
