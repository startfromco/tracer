import { beforeEach, expect, test, vi } from 'vitest'
import { createSnapshotScheduler } from './snapshot-scheduler'

let shot: string[]
let scheduler: ReturnType<typeof createSnapshotScheduler<string>>

beforeEach(() => {
  vi.useFakeTimers()
  shot = []
  scheduler = createSnapshotScheduler<string>((route) => shot.push(route), {
    setTimeout,
    clearTimeout,
  })
})

test('shoots once the tab has had no requests in flight for 500 ms', () => {
  scheduler.schedule('/home')
  vi.advanceTimersByTime(499)
  expect(shot).toEqual([])
  vi.advanceTimersByTime(1)
  expect(shot).toEqual(['/home'])
})

test('waits for 500 ms after the last in-flight request ends', () => {
  scheduler.requestStarted('a')
  scheduler.schedule('/home')
  vi.advanceTimersByTime(300)
  scheduler.requestStarted('b')
  scheduler.requestEnded('a')
  vi.advanceTimersByTime(1000)
  expect(shot).toEqual([])
  scheduler.requestEnded('b')
  vi.advanceTimersByTime(499)
  expect(shot).toEqual([])
  vi.advanceTimersByTime(1)
  expect(shot).toEqual(['/home'])
})

test('a request that starts and ends while waiting restarts the quiet period', () => {
  scheduler.schedule('/home')
  vi.advanceTimersByTime(400)
  scheduler.requestStarted('a')
  scheduler.requestEnded('a')
  vi.advanceTimersByTime(400)
  expect(shot).toEqual([])
  vi.advanceTimersByTime(100)
  expect(shot).toEqual(['/home'])
})

test('shoots anyway 5,000 ms after scheduling when the network never settles', () => {
  scheduler.requestStarted('long-poll')
  scheduler.schedule('/home')
  vi.advanceTimersByTime(4999)
  expect(shot).toEqual([])
  vi.advanceTimersByTime(1)
  expect(shot).toEqual(['/home'])
  vi.advanceTimersByTime(10_000)
  expect(shot).toEqual(['/home'])
})

test('a newer Route replaces the Snapshot still waiting, and waits afresh', () => {
  scheduler.requestStarted('a')
  scheduler.schedule('/home')
  vi.advanceTimersByTime(4000)
  scheduler.schedule('/cart')
  vi.advanceTimersByTime(4999)
  expect(shot).toEqual([])
  vi.advanceTimersByTime(1)
  expect(shot).toEqual(['/cart'])
})

test('cancel drops the waiting Snapshot', () => {
  scheduler.schedule('/home')
  scheduler.cancel()
  vi.advanceTimersByTime(10_000)
  expect(shot).toEqual([])
})
