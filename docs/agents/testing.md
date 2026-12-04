# Testing gotchas

Traps found while building, that no config file shows.

- **Wait on what you check.** A test waits for the outcome it asserts (`vi.waitFor(() => expect(...))`), never a fixed delay of real time; the `no-real-time-wait` Biome plugin rejects `new Promise(r => setTimeout(r, N))` in tests. To prove something did _not_ happen, send a later, distinct event down the same path and wait for that: messages are handled in order, so its arrival proves the earlier one was handled and ignored.
- **`vi.waitFor` advances fake timers** while it polls. Under `vi.useFakeTimers`, wait by flushing with `setImmediate` instead, and fake only what the test needs (`toFake: ['setTimeout', 'clearTimeout']`).
- **Pin the clock for dates.** A test that builds "today" or "yesterday" from `Date.now()` fails just after midnight. Use `vi.useFakeTimers({ toFake: ['Date'] })` and `vi.setSystemTime(<a fixed midday>)`.
- **Blobs and fake IndexedDB.** jsdom's `Blob` does not survive a round trip through `fake-indexeddb`. Tests that store Blobs (storage, background) run in the `node` environment (`// @vitest-environment node`); panel tests see Snapshot images as plain objects.
