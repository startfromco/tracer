import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import { installFakeChrome } from '../testing/fake-chrome'
import { MatchPatternsPage } from './MatchPatternsPage'
import { TooltipProvider } from './ui/tooltip'

let fake: ReturnType<typeof installFakeChrome>

beforeEach(() => {
  fake = installFakeChrome()
})

const input = () => screen.getByPlaceholderText('e.g. api.example.com/track') as HTMLInputElement
const stored = async () =>
  (await fake.chrome.storage.local.get('matchPatternConfig')).matchPatternConfig

function type(value: string) {
  fireEvent.change(input(), { target: { value } })
}

async function renderPage(active = 0) {
  render(
    <TooltipProvider>
      <MatchPatternsPage onBack={() => {}} />
    </TooltipProvider>,
  )
  await screen.findByText(`${active} active`)
}

test('Enter adds the trimmed pattern and clears the input', async () => {
  await renderPage()
  type('  g/collect  ')
  await act(async () => fireEvent.submit(input()))
  expect(await stored()).toEqual({ custom: ['g/collect'] })
  expect(screen.getByText('g/collect')).toBeDefined()
  expect(input().value).toBe('')
})

test('the + button adds a pattern', async () => {
  await renderPage()
  type('b/ss')
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add Custom Pattern' })))
  expect(await stored()).toEqual({ custom: ['b/ss'] })
})

test('blank and duplicate patterns are ignored', async () => {
  await fake.chrome.storage.local.set({ matchPatternConfig: { custom: ['g/collect'] } })
  await renderPage(1)
  type('   ')
  await act(async () => fireEvent.submit(input()))
  type(' g/collect ')
  await act(async () => fireEvent.submit(input()))
  expect(await stored()).toEqual({ custom: ['g/collect'] })
  expect(fake.chrome.storage.local.set).toHaveBeenCalledTimes(1)
})

test('the delete button removes a pattern', async () => {
  await fake.chrome.storage.local.set({ matchPatternConfig: { custom: ['g/collect', 'b/ss'] } })
  await renderPage(2)
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: 'Delete Custom Pattern g/collect' })),
  )
  expect(await stored()).toEqual({ custom: ['b/ss'] })
  expect(screen.getByText('1 active')).toBeDefined()
  expect(screen.queryByText('g/collect')).toBeNull()
})

test('the delete button is revealed on hover or focus', async () => {
  await fake.chrome.storage.local.set({ matchPatternConfig: { custom: ['g/collect'] } })
  await renderPage(1)
  const remove = await screen.findByRole('button', { name: 'Delete Custom Pattern g/collect' })
  expect(remove.className).toContain('opacity-0')
  expect(remove.className).toContain('group-hover:opacity-100')
  expect(remove.className).toContain('focus-visible:opacity-100')
})

test('a change made in another panel shows without a reload', async () => {
  await renderPage()
  await act(() => fake.chrome.storage.local.set({ matchPatternConfig: { custom: ['x/y'] } }))
  expect(screen.getByText('x/y')).toBeDefined()
  expect(screen.getByText('1 active')).toBeDefined()
})
