import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { CapturedRequest } from '../domain/captured-request'
import { RequestDetails } from './RequestDetails'
import { TooltipProvider } from './ui/tooltip'

const captured = (overrides: Partial<CapturedRequest> = {}): CapturedRequest => ({
  id: 'r1',
  tabId: 3,
  method: 'GET',
  url: 'https://www.google-analytics.com/g/collect?v=2&en=page_view&dl=x',
  query: 'v=2&en=page_view&dl=x',
  sentAt: Date.UTC(2026, 10, 19, 11, 43, 37),
  matchedPattern: 'g/collect',
  resourceType: 'ping',
  initiator: 'https://shop.example.com',
  ...overrides,
})

const show = (request = captured()) =>
  render(
    <TooltipProvider>
      <RequestDetails request={request} />
    </TooltipProvider>,
  )

const platform = (value: string) =>
  Object.defineProperty(navigator, 'platform', { value, configurable: true })

afterEach(() => platform(''))

// jsdom does not scroll; this records what the Find bar scrolls into view.
const scrolled: Element[] = []
beforeEach(() => {
  scrolled.length = 0
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this)
  }
})

const findInput = () => screen.queryByRole('searchbox', { name: 'Find in request' })

test('Cmd+F on macOS opens the Find bar with its text focused and selected, instead of the browser find', () => {
  platform('MacIntel')
  show()
  expect(findInput()).toBeNull()
  expect(fireEvent.keyDown(document, { key: 'f', ctrlKey: true })).toBe(true)
  expect(findInput()).toBeNull()
  expect(fireEvent.keyDown(document, { key: 'f', metaKey: true })).toBe(false)
  const input = findInput() as HTMLInputElement
  expect(document.activeElement).toBe(input)
  fireEvent.change(input, { target: { value: 'page' } })
  input.setSelectionRange(4, 4)
  fireEvent.keyDown(document, { key: 'f', metaKey: true })
  expect([input.selectionStart, input.selectionEnd]).toEqual([0, 4])
})

test('Ctrl+F opens the Find bar off macOS', () => {
  platform('Win32')
  show()
  expect(fireEvent.keyDown(document, { key: 'f', metaKey: true })).toBe(true)
  expect(fireEvent.keyDown(document, { key: 'F', ctrlKey: true })).toBe(false)
  expect(document.activeElement).toBe(findInput())
})

const openFind = (query: string) => {
  platform('Win32')
  fireEvent.keyDown(document, { key: 'f', ctrlKey: true })
  fireEvent.change(findInput() as HTMLInputElement, { target: { value: query } })
}
const marks = () => [...document.querySelectorAll('mark[data-find-match]')]

test('matches in the decoded payload are marked and counted', () => {
  show()
  openFind('PAGE_')
  expect(marks().map((mark) => mark.textContent)).toContain('page_')
  expect(screen.getByText(`1 of ${marks().length}`)).toBeDefined()
  openFind('nothing like this')
  expect(marks()).toEqual([])
  expect(screen.getByText('0 matches')).toBeDefined()
})

const markText = () => marks().map((mark) => mark.textContent)

const panelText = () =>
  [...document.querySelectorAll('[role="tabpanel"] mark[data-find-match]')].map(
    (mark) => mark.parentElement?.textContent,
  )

test('marks re-apply as the Headers and Response tabs, the List view and Hits change the content', async () => {
  show(
    captured({
      method: 'POST',
      url: 'https://www.google-analytics.com/g/collect?v=2',
      query: 'v=2',
      requestBody: 'en=first_zz\nen=second_zz',
      requestHeaders: [{ name: 'X-Zz', value: 'header_zz' }],
      statusCode: 200,
      responseBody: 'body_zz',
    }),
  )
  openFind('zz')
  expect(panelText()).toContain('first_zz')
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Headers' }))
  await vi.waitFor(() => expect(panelText()).toEqual(['X-Zz', 'header_zz']))
  // The heading, `first_zz +1`, matches too.
  expect(screen.getByText('1 of 3')).toBeDefined()
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Response' }))
  await vi.waitFor(() => expect(panelText()).toEqual(['body_zz']))
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Payload' }))
  fireEvent.click(screen.getByRole('button', { name: 'List view' }))
  fireEvent.click(screen.getByRole('button', { name: /second_zz/ }))
  await vi.waitFor(() => expect(panelText()).toContain('second_zz'))
  expect(panelText()).not.toContain('first_zz')
})

test('marks follow a new request', async () => {
  const { rerender } = show()
  openFind('zebra')
  expect(marks()).toEqual([])
  rerender(
    <TooltipProvider>
      <RequestDetails
        request={captured({
          id: 'r2',
          url: 'https://api.example.com/v1?x=zebra',
          query: 'x=zebra',
        })}
      />
    </TooltipProvider>,
  )
  await vi.waitFor(() => expect(markText()).toContain('zebra'))
})

test('closing the Find bar leaves the content exactly as it was', () => {
  const { container } = show()
  const before = container.innerHTML
  openFind('page')
  expect(marks().length).toBeGreaterThan(1)
  fireEvent.keyDown(findInput() as HTMLElement, { key: 'Escape' })
  expect(findInput()).toBeNull()
  expect(container.innerHTML).toBe(before)
})

test('Escape closes the Find bar and returns focus to where it was', () => {
  show()
  const copy = screen.getByRole('button', { name: 'Copy URL' })
  copy.focus()
  openFind('page')
  openFind('page')
  fireEvent.keyDown(findInput() as HTMLElement, { key: 'Escape' })
  expect(findInput()).toBeNull()
  expect(document.activeElement).toBe(copy)
})

test('Escape leaves the Find bar open while a modal dialog is open', () => {
  show()
  openFind('page')
  const dialog = document.body.appendChild(document.createElement('div'))
  dialog.setAttribute('role', 'dialog')
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(findInput()).not.toBeNull()
  dialog.remove()
})

test('Enter and Shift+Enter step through matches in the Raw view, wrapping and scrolling the active one into view', () => {
  show(
    captured({
      method: 'POST',
      url: 'https://api.example.com/v1',
      query: '',
      requestBody: '{"a":"qq","b":"qq","c":"qq"}',
    }),
  )
  openFind('qq')
  const input = findInput() as HTMLElement
  const active = () => marks().indexOf(document.querySelector('mark[data-find-active]') as Element)
  expect(screen.getByText('1 of 3')).toBeDefined()
  expect(active()).toBe(0)
  fireEvent.keyDown(input, { key: 'Enter' })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(screen.getByText('3 of 3')).toBeDefined()
  expect(active()).toBe(2)
  expect(scrolled.at(-1)).toBe(marks()[2])
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(active()).toBe(0)
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
  expect(screen.getByText('3 of 3')).toBeDefined()
  expect(scrolled.at(-1)).toBe(marks()[2])
})

const filterToggle = () => screen.getByRole('button', { name: 'Filter matches' })
const codeText = () => document.querySelector('[role="tabpanel"] pre')?.textContent

test('Filter matches prunes a JSON block to its matching branches, and turning it off restores it', async () => {
  const requestBody = JSON.stringify({ keep: { a: 1, b: [2, 3] }, drop: 'x', list: ['qq-1', 'no'] })
  show(captured({ method: 'POST', url: 'https://api.example.com/v1', query: '', requestBody }))
  openFind('KEEP')
  expect(filterToggle().getAttribute('aria-pressed')).toBe('false')
  const full = codeText()
  fireEvent.click(filterToggle())
  expect(filterToggle().getAttribute('aria-pressed')).toBe('true')
  await vi.waitFor(() =>
    expect(JSON.parse(codeText() ?? '')).toEqual({ keep: { a: 1, b: [2, 3] } }),
  )
  openFind('qq')
  await vi.waitFor(() => expect(JSON.parse(codeText() ?? '')).toEqual({ list: ['qq-1'] }))
  fireEvent.click(filterToggle())
  await vi.waitFor(() => expect(codeText()).toBe(full))
})

test('Filter matches shows only matching lines of a plain-text block, and closing the bar restores them', async () => {
  show(
    captured({
      method: 'POST',
      url: 'https://api.example.com/v1',
      query: '',
      requestBody: 'alpha qq\nbeta\ngamma QQ',
    }),
  )
  openFind('qq')
  fireEvent.click(filterToggle())
  await vi.waitFor(() => expect(codeText()).toBe('alpha qq\ngamma QQ'))
  fireEvent.click(screen.getByRole('button', { name: 'Close Find' }))
  await vi.waitFor(() => expect(codeText()).toBe('alpha qq\nbeta\ngamma QQ'))
})

const rowKeys = (list: Element) => [...list.querySelectorAll('dt')].map((dt) => dt.textContent)

test('Filter matches shows only raw parameters and headers whose key or value matches', async () => {
  show(
    captured({
      method: 'POST',
      url: 'https://api.example.com/v1',
      query: '',
      requestBody: 'qqkey=1&b=has_qq&c=3',
      requestHeaders: [
        { name: 'X-Qq', value: '1' },
        { name: 'Accept', value: 'qq/json' },
        { name: 'Other', value: 'x' },
      ],
    }),
  )
  openFind('qq')
  fireEvent.click(filterToggle())
  const panel = () => screen.getByRole('tabpanel')
  await vi.waitFor(() => expect(rowKeys(panel())).toEqual(['qqkey', 'b']))
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Headers' }))
  await vi.waitFor(() =>
    expect(rowKeys(screen.getByRole('region', { name: 'Request headers' }))).toEqual([
      'X-Qq',
      'Accept',
    ]),
  )
})

test('Filter matches shows decoded parameters matching both the Find query and the parameter filter, in Table and List views', async () => {
  show(
    captured({
      url: 'https://www.google-analytics.com/g/collect?v=2&en=page_view&dl=https%3A%2F%2Fqq.example&dt=qq%20title&ul=en',
      query: 'v=2&en=page_view&dl=https%3A%2F%2Fqq.example&dt=qq%20title&ul=en',
    }),
  )
  const panel = () => screen.getByRole('tabpanel')
  const keys = () => [...panel().querySelectorAll('code')].map((code) => code.textContent)
  fireEvent.click(screen.getByRole('button', { name: 'Table view' }))
  openFind('qq')
  const all = keys()
  fireEvent.click(filterToggle())
  await vi.waitFor(() => expect(keys()).toEqual(['dl', 'dt']))
  expect(screen.getByText(`1 of ${marks().length}`)).toBeDefined()
  fireEvent.change(screen.getByRole('searchbox', { name: 'Filter parameters' }), {
    target: { value: 'title' },
  })
  await vi.waitFor(() => expect(keys()).toEqual(['dt']))
  fireEvent.click(screen.getByRole('button', { name: 'List view' }))
  await vi.waitFor(() => expect(keys()).toEqual(['dt']))
  fireEvent.change(screen.getByRole('searchbox', { name: 'Filter parameters' }), {
    target: { value: '' },
  })
  await vi.waitFor(() => expect(keys()).toEqual(['dl', 'dt']))
  fireEvent.click(filterToggle())
  fireEvent.click(screen.getByRole('button', { name: 'Table view' }))
  await vi.waitFor(() => expect(keys()).toEqual(all))
})

test('the count drops when filtering hides a match', async () => {
  const keys = () =>
    [...screen.getByRole('tabpanel').querySelectorAll('code')].map((code) => code.textContent)
  show(
    captured({
      url: 'https://www.google-analytics.com/g/collect?v=2&en=page_view&dl=https%3A%2F%2Fqq.example&dt=qq%20title',
      query: 'v=2&en=page_view&dl=https%3A%2F%2Fqq.example&dt=qq%20title',
    }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'Table view' }))
  openFind('qq')
  fireEvent.click(filterToggle())
  await vi.waitFor(() => expect(keys()).toEqual(['dl', 'dt']))
  const before = marks().length
  fireEvent.change(screen.getByRole('searchbox', { name: 'Filter parameters' }), {
    target: { value: 'title' },
  })
  await vi.waitFor(() => expect(keys()).toEqual(['dt']))
  expect(marks().length).toBe(before - 1)
  await screen.findByText(`1 of ${before - 1}`)
})

test('Filter matches hides a decoded parameter that matches only on its hidden wire key', async () => {
  show(
    captured({
      url: 'https://www.google-analytics.com/g/collect?v=2&en=page_view&ep.color=red',
      query: 'v=2&en=page_view&ep.color=red',
    }),
  )
  const keys = () =>
    [...screen.getByRole('tabpanel').querySelectorAll('code')].map((code) => code.textContent)
  openFind('ep.')
  fireEvent.click(filterToggle())
  await vi.waitFor(() => expect(keys()).not.toContain('color'))
})

test('the Headers counts are what Filter matches shows', async () => {
  show(
    captured({
      requestHeaders: [
        { name: 'X-Qq', value: '1' },
        { name: 'Other', value: 'x' },
      ],
    }),
  )
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Headers' }))
  openFind('qq')
  const heading = () =>
    screen.getByRole('region', { name: 'Request headers' }).querySelector('h2')?.textContent
  expect(heading()).toBe('Request headers 2')
  fireEvent.click(filterToggle())
  await vi.waitFor(() => expect(heading()).toBe('Request headers 1'))
})

test('with Filter matches on, Copy copies what is shown', async () => {
  const writeText = vi.fn(async (_: string) => {})
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  show(
    captured({
      method: 'POST',
      url: 'https://api.example.com/v1',
      query: '',
      requestBody: 'alpha qq\nbeta',
    }),
  )
  openFind('qq')
  fireEvent.click(filterToggle())
  fireEvent.click(screen.getByRole('button', { name: 'Copy payload' }))
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('alpha qq'))
})

test('with Filter matches on, Copy raw payload and Copy all as JSON copy the shown parameters', async () => {
  const writeText = vi.fn(async (_: string) => {})
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const { unmount } = show(
    captured({
      method: 'POST',
      url: 'https://api.example.com/v1',
      query: '',
      requestBody: 'a=qq&b=2',
    }),
  )
  openFind('qq')
  fireEvent.click(filterToggle())
  fireEvent.click(screen.getByRole('button', { name: 'Copy raw payload' }))
  await vi.waitFor(() => expect(writeText).toHaveBeenLastCalledWith('a=qq'))
  unmount()
  show(
    captured({
      url: 'https://www.google-analytics.com/g/collect?v=2&en=page_view&dt=qq',
      query: 'v=2&en=page_view&dt=qq',
    }),
  )
  openFind('qq')
  fireEvent.click(filterToggle())
  fireEvent.click(screen.getByRole('button', { name: 'Copy all as JSON' }))
  await vi.waitFor(() =>
    expect(JSON.parse(writeText.mock.lastCall?.[0] ?? '')).toEqual({ dt: 'qq' }),
  )
})
