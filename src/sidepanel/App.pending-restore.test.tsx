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
