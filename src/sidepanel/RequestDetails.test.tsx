import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import { RequestDetails } from './RequestDetails'
import { TooltipProvider } from './ui/tooltip'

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
