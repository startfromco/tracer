import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, expect, test, vi } from 'vitest'
import type { Recording } from '../domain/recording'
import { putRecording } from '../storage/db'
import { type FakePort, installFakeChrome } from '../testing/fake-chrome'
import { App } from './App'

// jsdom has no matchMedia; a wide panel keeps the sidebar open.
window.matchMedia = (query: string) =>
  ({
    matches: query === '(min-width: 560px)',
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList

let fake: ReturnType<typeof installFakeChrome>

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  fake = installFakeChrome()
  localStorage.clear()
})

const leftOff = (...ids: string[]) =>
  chrome.storage.local.set({
    focusMode: { disabledExtensionIds: ids, notificationsBlocked: false },
  })
const storedState = async () => (await chrome.storage.local.get('focusMode')).focusMode
const banner = () => screen.findByRole('region', { name: 'Pending Restore' })

const port = () => fake.chrome.runtime.connect.mock.results[0].value as FakePort
/** The ids each FORGET_PENDING_RESTORE the panel sent the background named. */
const forgotten = () =>
  port()
    .sent.filter((m) => (m as { type: string }).type === 'FORGET_PENDING_RESTORE')
    .map((m) => (m as { ids: string[] }).ids)
const recording: Recording = {
  id: 'rec1',
  tabId: 3,
  url: 'https://shop.example.com/',
  name: 'shop.example.com',
  startedAt: 1_000_000,
}
/** Saves `next` as the background would, then announces it. */
async function changed(next: Recording) {
  await putRecording(next)
  await act(() => port().peer.postMessage({ type: 'RECORDING_CHANGED', id: next.id }))
}

test('every panel shows what Focus Mode left off, by name', async () => {
  await leftOff('a', 'b')
  render(<App tabId={3} />)
  const shown = await banner()
  expect(within(shown).getByText('Focus Mode left 2 extensions off')).toBeDefined()
  expect(await within(shown).findByText('Extension a')).toBeDefined()
  expect(await within(shown).findByText('Extension b')).toBeDefined()
})

test('the banner hides while Focus Mode is engaged, and returns when the last Recording stops', async () => {
  await leftOff('a')
  await putRecording(recording)
  render(<App tabId={3} />)
  await changed({ ...recording, stoppedAt: 2_000_000 })
  await banner()
  await changed({ ...recording, id: 'rec2' })
  await vi.waitFor(() =>
    expect(screen.queryByRole('region', { name: 'Pending Restore' })).toBeNull(),
  )
})

test('the banner goes once the saved state is empty', async () => {
  await leftOff('a')
  render(<App tabId={3} />)
  await banner()
  await chrome.storage.local.remove('focusMode')
  await vi.waitFor(() =>
    expect(screen.queryByRole('region', { name: 'Pending Restore' })).toBeNull(),
  )
})

/** Chrome turns on every id but `refused`; `get` reports what it did. */
function chromeRefuses(...refused: string[]) {
  const { management } = fake.chrome
  management.setEnabled.mockImplementation(async (id) => {
    if (refused.includes(id)) throw new Error('needs a user gesture')
  })
  management.get.mockImplementation(
    async (id) =>
      ({
        id,
        name: `Extension ${id}`,
        enabled: !refused.includes(id),
      }) as chrome.management.ExtensionInfo,
  )
}
const button = (name: string) =>
  within(screen.getByRole('region', { name: 'Pending Restore' })).getByRole('button', { name })

test('Turn all on turns each extension on in turn, from the panel, and has the background forget those that came on', async () => {
  await leftOff('a', 'b', 'c')
  chromeRefuses('b')
  render(<App tabId={3} />)
  await banner()
  fireEvent.click(await screen.findByRole('button', { name: 'Turn all on' }))
  await vi.waitFor(() => expect(forgotten()).toEqual([['a', 'c']]))
  // The panel never writes the saved state itself (ADR-0004).
  expect(await storedState()).toEqual({
    disabledExtensionIds: ['a', 'b', 'c'],
    notificationsBlocked: false,
  })
  await leftOff('b')
  expect(fake.chrome.management.setEnabled.mock.calls).toEqual([
    ['a', true],
    ['b', true],
    ['c', true],
  ])
  expect(await screen.findByRole('button', { name: 'Retry Extension b' })).toBeDefined()
  expect(screen.queryByText('Extension a')).toBeNull()
})

test('a row that fails again links to chrome://extensions; a Retry that works clears the banner', async () => {
  await leftOff('b')
  chromeRefuses('b')
  render(<App tabId={3} />)
  await banner()
  fireEvent.click(await screen.findByRole('button', { name: 'Turn all on' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Retry Extension b' }))
  fireEvent.click(await screen.findByRole('link', { name: 'Open chrome://extensions' }))
  expect(fake.chrome.tabs.create).toHaveBeenCalledWith({ url: 'chrome://extensions' })
  chromeRefuses()
  fireEvent.click(button('Retry Extension b'))
  await vi.waitFor(() => expect(forgotten()).toEqual([['b']]))
  // The background's write clears the banner.
  await chrome.storage.local.remove('focusMode')
  await vi.waitFor(() =>
    expect(screen.queryByRole('region', { name: 'Pending Restore' })).toBeNull(),
  )
})

test('Leave them off forgets the extensions without turning any on', async () => {
  await chrome.storage.local.set({
    focusMode: { disabledExtensionIds: ['a'], notificationsBlocked: true },
  })
  render(<App tabId={3} />)
  await banner()
  fireEvent.click(button('Leave them off'))
  await vi.waitFor(() => expect(forgotten()).toEqual([['a']]))
  expect(fake.chrome.management.setEnabled).not.toHaveBeenCalled()
})

test('with the management permission revoked, the button asks for it, then restores', async () => {
  await leftOff('a')
  fake.chrome.permissions.contains.mockResolvedValue(false)
  render(<App tabId={3} />)
  await banner()
  fireEvent.click(await screen.findByRole('button', { name: 'Grant permission' }))
  await vi.waitFor(() => expect(forgotten()).toEqual([['a']]))
  expect(fake.chrome.permissions.request).toHaveBeenCalledWith({ permissions: ['management'] })
  expect(fake.chrome.management.setEnabled).toHaveBeenCalledWith('a', true)
})

test('a refused permission leaves everything saved', async () => {
  await leftOff('a')
  fake.chrome.permissions.contains.mockResolvedValue(false)
  fake.chrome.permissions.request.mockResolvedValue(false)
  render(<App tabId={3} />)
  await banner()
  fireEvent.click(await screen.findByRole('button', { name: 'Grant permission' }))
  await vi.waitFor(() => expect(fake.chrome.permissions.request).toHaveBeenCalled())
  expect(fake.chrome.management.setEnabled).not.toHaveBeenCalled()
  expect(await storedState()).toEqual({ disabledExtensionIds: ['a'], notificationsBlocked: false })
})

test('the button follows the management permission as Chrome removes and grants it', async () => {
  await leftOff('a')
  render(<App tabId={3} />)
  await screen.findByRole('button', { name: 'Turn all on' })
  fake.chrome.permissions.contains.mockResolvedValue(false)
  act(() => void fake.chrome.permissions.onRemoved.dispatch({ permissions: ['management'] }))
  await screen.findByRole('button', { name: 'Grant permission' })
  fake.chrome.permissions.contains.mockResolvedValue(true)
  act(() => void fake.chrome.permissions.onAdded.dispatch({ permissions: ['management'] }))
  await screen.findByRole('button', { name: 'Turn all on' })
})

test('Turn all on is a ghost button above a view with its own filled button, else the filled one', async () => {
  await leftOff('a')
  render(<App tabId={3} />)
  await banner()
  // The empty Request Details offers its own filled Open Match patterns.
  expect(
    screen.getAllByRole('button').filter((b) => b.classList.contains('bg-primary')),
  ).toHaveLength(1)
  expect(button('Turn all on').classList).not.toContain('bg-primary')
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
  await vi.waitFor(() => expect(button('Turn all on').classList).toContain('bg-primary'))
})
