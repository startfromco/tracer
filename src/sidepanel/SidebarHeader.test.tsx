import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { expect, test, vi } from 'vitest'
import { SidebarHeader } from './SidebarHeader'
import { TooltipProvider } from './ui/tooltip'

const header = (props: Partial<ComponentProps<typeof SidebarHeader>> = {}) =>
  render(
    <TooltipProvider>
      <SidebarHeader capturing={false} onOpenMatchPatterns={() => {}} {...props} />
    </TooltipProvider>,
  )

const lamp = () => screen.getByRole('status')
const lampTooltip = async () => {
  fireEvent.focus(lamp())
  return (await screen.findByRole('tooltip')).textContent
}

const pageView = {
  id: 'a',
  tabId: 3,
  method: 'POST',
  url: 'https://a.com/g/collect?v=2&en=page_view',
  query: 'v=2&en=page_view',
  sentAt: new Date(2026, 11, 3, 9, 5, 7).getTime(),
  matchedPattern: 'g/collect',
  resourceType: 'xmlhttprequest',
}

test('the capture lamp is primary and names the last event while capturing', async () => {
  header({ capturing: true, last: pageView })
  expect(lamp().classList).toContain('bg-primary')
  expect(lamp().tabIndex).toBe(0)
  expect(await lampTooltip()).toBe('Capturing · last page_view at 09:05:07')
})

test('with nothing captured yet the lamp is waiting for a matching request', async () => {
  header({ capturing: true })
  expect(await lampTooltip()).toBe('Capturing · waiting for a matching request')
})

test('with no active patterns the lamp is muted and a notice links to Match patterns', async () => {
  const onOpenMatchPatterns = vi.fn()
  header({ onOpenMatchPatterns })
  expect(lamp().classList).not.toContain('bg-primary')
  expect(await lampTooltip()).toBe('Not capturing')
  fireEvent.click(screen.getByRole('button', { name: 'Add a Match pattern' }))
  expect(onOpenMatchPatterns).toHaveBeenCalled()
})

test('the notice is gone while capturing', () => {
  header({ capturing: true })
  expect(screen.queryByRole('button', { name: 'Add a Match pattern' })).toBeNull()
})

test('the brand title links devvrat to devvrat.cc in a new tab', () => {
  header()
  const link = screen.getByRole('link', { name: 'devvrat' })
  expect(link.closest('p')?.textContent).toBe('Tracer by devvrat')
  expect(link.getAttribute('href')).toBe('https://devvrat.cc')
  expect(link.getAttribute('target')).toBe('_blank')
  expect(link.getAttribute('rel')).toBe('noopener noreferrer')
})
