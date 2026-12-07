import 'fake-indexeddb/auto'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, expect, test, vi } from 'vitest'
import { installFakeChrome } from '../testing/fake-chrome'
import { App } from './App'

// jsdom has no matchMedia; a wide panel keeps the sidebar open.
window.matchMedia = (query: string) =>
  ({
    matches: query === '(min-width: 560px)',
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList

let fake: ReturnType<typeof installFakeChrome>['chrome']

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  fake = installFakeChrome().chrome
  localStorage.clear()
})

const settingsButton = () => screen.getByRole('button', { name: 'Settings' })
const recordSnapshots = () => screen.getByRole('switch', { name: 'Record Snapshots' })

test('the Settings rail button opens a Recording card with Record Snapshots off', async () => {
  render(<App tabId={3} />)
  expect(settingsButton().getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(settingsButton())
  expect(settingsButton().getAttribute('aria-pressed')).toBe('true')
  const card = screen.getByRole('region', { name: 'Recording' })
  expect(within(card).getByText('Changes apply to Recordings you start afterwards.')).toBeDefined()
  await vi.waitFor(() => expect(recordSnapshots().getAttribute('aria-checked')).toBe('false'))
  fireEvent.click(settingsButton())
  expect(screen.queryByRole('region', { name: 'Recording' })).toBeNull()
})

test('turning Record Snapshots on stores it under recordingSettings, keeping other keys', async () => {
  await chrome.storage.local.set({ recordingSettings: { focusMode: false } })
  render(<App tabId={3} />)
  fireEvent.click(settingsButton())
  // The switch waits for the stored value before it can change.
  await vi.waitFor(() => expect(recordSnapshots().hasAttribute('disabled')).toBe(false))
  fireEvent.click(recordSnapshots())
  await vi.waitFor(async () =>
    expect((await chrome.storage.local.get('recordingSettings')).recordingSettings).toEqual({
      focusMode: false,
      snapshots: true,
    }),
  )
  expect(recordSnapshots().getAttribute('aria-checked')).toBe('true')
})

test('the Record tooltip says whether Snapshots will be saved', async () => {
  render(<App tabId={3} />)
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Recordings' }))
  const record = screen.getByRole('button', { name: 'Record journey' })
  fireEvent.focus(record)
  expect((await screen.findByRole('tooltip')).textContent).toContain(
    'Saves every request that matches your patterns on this tab until you stop. Snapshots are off.',
  )
  fireEvent.blur(record)
  await chrome.storage.local.set({ recordingSettings: { snapshots: true } })
  fireEvent.focus(record)
  await vi.waitFor(() =>
    expect(screen.getByRole('tooltip').textContent).toContain(
      'Saves every request that matches your patterns on this tab, and a Snapshot of each page, until you stop.',
    ),
  )
})

const focusMode = () => screen.getByRole('switch', { name: 'Focus Mode' })

test('the Recording card has a Focus Mode switch, off by default', async () => {
  render(<App tabId={3} />)
  fireEvent.click(settingsButton())
  await vi.waitFor(() => expect(focusMode().hasAttribute('disabled')).toBe(false))
  expect(focusMode().getAttribute('aria-checked')).toBe('false')
})

const storedSettings = async () =>
  (await chrome.storage.local.get('recordingSettings')).recordingSettings

test('turning Focus Mode on asks for its permissions in the click, then stores it on', async () => {
  render(<App tabId={3} />)
  fireEvent.click(settingsButton())
  await vi.waitFor(() => expect(focusMode().hasAttribute('disabled')).toBe(false))
  fireEvent.click(focusMode())
  // Called synchronously, inside the user gesture.
  expect(chrome.permissions.request).toHaveBeenCalledWith({
    permissions: ['management', 'contentSettings'],
  })
  await vi.waitFor(async () => expect(await storedSettings()).toEqual({ focusMode: true }))
  expect(focusMode().getAttribute('aria-checked')).toBe('true')
})

test('denying the permissions explains why and leaves Focus Mode off', async () => {
  fake.permissions.request.mockResolvedValue(false)
  render(<App tabId={3} />)
  fireEvent.click(settingsButton())
  await vi.waitFor(() => expect(focusMode().hasAttribute('disabled')).toBe(false))
  fireEvent.click(focusMode())
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Focus Mode needs permission to manage your extensions and site notifications.',
  )
  expect(focusMode().getAttribute('aria-checked')).toBe('false')
  expect(await storedSettings()).toBeUndefined()
})

const grantButton = () => screen.queryByRole('button', { name: 'Grant permission' })

test('Focus Mode on without its permission offers to grant it again', async () => {
  fake.permissions.contains.mockResolvedValue(false)
  await chrome.storage.local.set({ recordingSettings: { focusMode: true } })
  render(<App tabId={3} />)
  fireEvent.click(settingsButton())
  await vi.waitFor(() => expect(grantButton()).not.toBeNull())
  fireEvent.click(grantButton() as HTMLElement)
  expect(fake.permissions.request).toHaveBeenCalledWith({
    permissions: ['management', 'contentSettings'],
  })
})

test('Focus Mode on with its permission offers no grant', async () => {
  await chrome.storage.local.set({ recordingSettings: { focusMode: true } })
  render(<App tabId={3} />)
  fireEvent.click(settingsButton())
  await vi.waitFor(() => expect(focusMode().getAttribute('aria-checked')).toBe('true'))
  await vi.waitFor(() => expect(fake.permissions.contains).toHaveBeenCalled())
  expect(grantButton()).toBeNull()
})

const extension = (info: Partial<chrome.management.ExtensionInfo>) =>
  ({
    type: 'extension',
    enabled: true,
    mayDisable: true,
    ...info,
  }) as chrome.management.ExtensionInfo

test('with Focus Mode on, Settings lists the enabled extensions it may turn off, alphabetically', async () => {
  fake.management.getAll.mockResolvedValue([
    extension({ id: 'pw', name: 'Passwords' }),
    extension({ id: 'tracer-test-id', name: 'Tracer' }),
    extension({ id: 'ad', name: 'Ad Blocker' }),
    extension({ id: 'off', name: 'Already Off', enabled: false }),
    extension({ id: 'policy', name: 'Company Policy', mayDisable: false }),
    extension({ id: 'theme', name: 'Dark Theme', type: 'theme' }),
  ])
  await chrome.storage.local.set({ recordingSettings: { focusMode: true } })
  render(<App tabId={3} />)
  fireEvent.click(settingsButton())
  const group = await screen.findByRole('group', { name: 'Keep enabled during Focus Mode' })
  await vi.waitFor(() =>
    expect(
      within(group)
        .getAllByRole('checkbox')
        .map((box) => box.closest('label')?.textContent),
    ).toEqual(['Ad Blocker', 'Passwords']),
  )
})

test('a checked extension is stored as excluded; turning Focus Mode off hides the list and keeps it', async () => {
  fake.management.getAll.mockResolvedValue([
    extension({ id: 'pw', name: 'Passwords' }),
    extension({ id: 'ad', name: 'Ad Blocker' }),
  ])
  await chrome.storage.local.set({
    recordingSettings: { focusMode: true, focusModeExcludedExtensionIds: ['ad'] },
  })
  render(<App tabId={3} />)
  fireEvent.click(settingsButton())
  const passwords = await screen.findByRole('checkbox', { name: 'Passwords' })
  expect(screen.getByRole('checkbox', { name: 'Ad Blocker' })).toHaveProperty('checked', true)
  expect(passwords).toHaveProperty('checked', false)
  fireEvent.click(passwords)
  await vi.waitFor(async () =>
    expect(await storedSettings()).toEqual({
      focusMode: true,
      focusModeExcludedExtensionIds: ['ad', 'pw'],
    }),
  )
  await vi.waitFor(() => expect(passwords).toHaveProperty('checked', true))
  fireEvent.click(focusMode())
  await vi.waitFor(() =>
    expect(screen.queryByRole('group', { name: 'Keep enabled during Focus Mode' })).toBeNull(),
  )
  expect(await storedSettings()).toEqual({
    focusMode: false,
    focusModeExcludedExtensionIds: ['ad', 'pw'],
  })
})
