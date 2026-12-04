import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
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
