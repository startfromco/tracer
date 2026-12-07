import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import { parsePatternUpload } from '../domain/pattern-upload'
import type { AppConfig } from '../storage/match-patterns'
import { installFakeChrome } from '../testing/fake-chrome'
import { MatchPatternsPage } from './MatchPatternsPage'
import { TooltipProvider } from './ui/tooltip'

let fake: ReturnType<typeof installFakeChrome>

beforeEach(() => {
  fake = installFakeChrome()
})

const stored = async () =>
  (await fake.chrome.storage.local.get('matchPatternConfig')).matchPatternConfig

const app = (appName: string, enabled: boolean, groups: Record<string, string[]>): AppConfig => ({
  appName,
  enabled,
  groups: Object.entries(groups).map(([name, patterns]) => ({ name, patterns })),
})

async function renderPage(apps: AppConfig[] = [], custom: string[] = []) {
  await fake.chrome.storage.local.set({ matchPatternConfig: { custom, apps } })
  render(
    <TooltipProvider>
      <MatchPatternsPage onBack={() => {}} />
    </TooltipProvider>,
  )
  await screen.findByText(/ active$/)
}

const fileInput = () => screen.getByLabelText('Upload Apps file') as HTMLInputElement

async function upload(content: unknown) {
  const text = typeof content === 'string' ? content : JSON.stringify(content)
  const file = new File([text], 'apps.json', { type: 'application/json' })
  await act(async () => fireEvent.change(fileInput(), { target: { files: [file] } }))
}

const appRow = (name: string) => screen.getByRole('region', { name: `App ${name}` })

test('the file picker accepts JSON files', async () => {
  await renderPage()
  expect(fileInput().accept).toBe('.json,application/json')
})

test('a valid upload is saved with every App on and its row shows the pattern count', async () => {
  await renderPage([], ['g/collect'])
  await upload({ appName: 'Shop', matchers: [{ name: 'GA4', matchers: ['g/collect', 'b/ss'] }] })
  expect(await stored()).toEqual({
    custom: ['g/collect'],
    apps: [app('Shop', true, { GA4: ['g/collect', 'b/ss'] })],
  })
  expect(within(appRow('Shop')).getByText('2 patterns')).toBeDefined()
  expect(screen.getByText('2 active')).toBeDefined()
})

test('an invalid upload lists every error path in an alert and saves nothing', async () => {
  await renderPage()
  await upload([{ appName: '', matchers: [] }])
  const alert = screen.getByRole('alert')
  expect(alert.textContent).toContain('$[0].appName: must be a non-blank string')
  expect(alert.textContent).toContain('$[0].matchers: must be a non-empty array of Pattern Groups')
  expect(fake.chrome.storage.local.set).toHaveBeenCalledTimes(1)
})

test('Sample lists the rules and downloads a sample that passes them', async () => {
  await renderPage()
  fireEvent.click(screen.getByRole('button', { name: 'Sample' }))
  const dialog = await screen.findByRole('dialog')
  expect(dialog.textContent).toContain('102,400 bytes')
  expect(dialog.textContent).toContain('Unknown keys are rejected')
  const download = within(dialog).getByRole('link', { name: 'Download sample' })
  expect(download.getAttribute('download')).toBe('tracer-match-patterns.sample.json')
  const href = download.getAttribute('href') ?? ''
  const json = decodeURIComponent(href.slice(href.indexOf(',') + 1))
  expect(parsePatternUpload(json).ok).toBe(true)
})

test('uploading an existing App asks first, and Replace keeps its on/off state', async () => {
  await renderPage([app('Shop', false, { Old: ['old'] }), app('Blog', true, { B: ['b'] })])
  await upload([
    { appName: 'Shop', matchers: [{ name: 'New', matchers: ['new'] }] },
    { appName: 'Docs', matchers: [{ name: 'D', matchers: ['d'] }] },
  ])
  expect(screen.getByText("Replace Shop? Each App's on/off state is kept.")).toBeDefined()
  expect(fake.chrome.storage.local.set).toHaveBeenCalledTimes(1)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Replace' })))
  expect(await stored()).toEqual({
    custom: [],
    apps: [
      app('Shop', false, { New: ['new'] }),
      app('Blog', true, { B: ['b'] }),
      app('Docs', true, { D: ['d'] }),
    ],
  })
  expect(screen.queryByText(/^Replace Shop/)).toBeNull()
})

test('Cancel on the replace banner saves nothing', async () => {
  await renderPage([app('Shop', true, { A: ['a'] })])
  await upload({ appName: 'Shop', matchers: [{ name: 'A', matchers: ['z'] }] })
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByText(/^Replace Shop/)).toBeNull()
  expect(fake.chrome.storage.local.set).toHaveBeenCalledTimes(1)
})

test('the switch turns an App off: muted name, faded groups, fewer active patterns', async () => {
  await renderPage([app('Shop', true, { GA4: ['g/collect', 'shared'] })], ['shared'])
  expect(screen.getByText('2 active')).toBeDefined()
  await act(async () =>
    fireEvent.click(within(appRow('Shop')).getByRole('switch', { name: 'Enable Shop' })),
  )
  expect(await stored()).toMatchObject({ apps: [{ enabled: false }] })
  expect(screen.getByText('1 active')).toBeDefined()
  expect(within(appRow('Shop')).getByText('Shop').className).toContain('text-muted-foreground')
  expect(within(appRow('Shop')).getByRole('list', { name: 'Shop groups' }).className).toContain(
    'opacity-50',
  )
})

test('delete swaps to Cancel and a destructive Delete', async () => {
  await renderPage([app('Shop', true, { A: ['a'] }), app('Blog', true, { B: ['b'] })])
  const row = appRow('Shop')
  fireEvent.click(within(row).getByRole('button', { name: 'Delete App Shop' }))
  fireEvent.click(within(row).getByRole('button', { name: 'Cancel' }))
  expect(fake.chrome.storage.local.set).toHaveBeenCalledTimes(1)
  fireEvent.click(within(row).getByRole('button', { name: 'Delete App Shop' }))
  const confirm = within(row).getByRole('button', { name: 'Delete' })
  expect(confirm.className).toContain('text-destructive')
  await act(async () => fireEvent.click(confirm))
  expect(await stored()).toEqual({ custom: [], apps: [app('Blog', true, { B: ['b'] })] })
})

test('Delete App asks a question naming the App, and keeps it until confirmed', async () => {
  await renderPage([app('Shop', true, { A: ['a', 'b'] })])
  fireEvent.click(within(appRow('Shop')).getByRole('button', { name: 'Delete App Shop' }))
  const alert = screen.getByRole('alert')
  expect(alert.textContent).toContain('Shop')
  expect(alert.textContent).toContain("can't be undone")
  expect(appRow('Shop')).toBeDefined()
  expect(await stored()).toEqual({ custom: [], apps: [app('Shop', true, { A: ['a', 'b'] })] })
  await act(async () => fireEvent.click(within(alert).getByRole('button', { name: 'Delete' })))
  expect(await stored()).toEqual({ custom: [], apps: [] })
})

test('the App row collapses', async () => {
  await renderPage([app('Shop', true, { GA4: ['g/collect'] })])
  const toggle = within(appRow('Shop')).getByRole('button', { name: /^Shop/ })
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByText('g/collect')).toBeNull()
})

const nine = app('Shop', true, {
  'GA4 events': ['g/collect', 'mp/collect', 'r/collect'],
  Adobe: ['b/ss', 'omtrdc.net', '2o7.net'],
  Pixels: ['facebook.com/tr', 'bat.bing.com', 'collect?v=1'],
})

test('an App with 8 patterns or fewer has no search', async () => {
  await renderPage([app('Shop', true, { A: ['1', '2', '3', '4', '5', '6', '7', '8'] })])
  expect(screen.queryByRole('searchbox')).toBeNull()
})

test('search keeps every pattern of a group whose name matches', async () => {
  await renderPage([nine])
  const search = within(appRow('Shop')).getByRole('searchbox')
  expect(search.getAttribute('placeholder')).toBe('Filter 9 patterns…')
  fireEvent.change(search, { target: { value: 'adobe' } })
  expect(screen.getByText('3 of 9')).toBeDefined()
  expect(screen.getByText('omtrdc.net')).toBeDefined()
  expect(screen.queryByText('g/collect')).toBeNull()
})

test('search by pattern substring shows only matching patterns', async () => {
  await renderPage([nine])
  fireEvent.change(within(appRow('Shop')).getByRole('searchbox'), { target: { value: 'collect' } })
  expect(screen.getByText('4 of 9')).toBeDefined()
  expect(screen.getByText('collect?v=1')).toBeDefined()
  expect(screen.queryByText('facebook.com/tr')).toBeNull()
  expect(screen.queryByText('b/ss')).toBeNull()
})

test('groups start open at 12 patterns or fewer', async () => {
  await renderPage([nine])
  const group = within(appRow('Shop')).getByRole('button', { name: /^Adobe/ })
  expect(group.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByText('b/ss')).toBeDefined()
})

test('groups start collapsed above 12 patterns and open while filtering', async () => {
  const big = app('Big', true, {
    A: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'],
    B: ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'],
  })
  await renderPage([big])
  expect(screen.queryByText('a1')).toBeNull()
  fireEvent.change(within(appRow('Big')).getByRole('searchbox'), { target: { value: 'a' } })
  expect(screen.getByText('a1')).toBeDefined()
  expect(
    within(appRow('Big')).getByRole('button', { name: /^A/ }).getAttribute('aria-expanded'),
  ).toBe('true')
})
