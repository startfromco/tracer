# How Effect v4 fits each extension context

Research for [#3](https://github.com/startfromco/tracer/issues/3) (map: [#1](https://github.com/startfromco/tracer/issues/1)). Checked on 2026-12-03 against `effect@4.2.0`.

Sources, in order of trust:

1. The `effect@4.2.0` package source and its bundled `ai-docs/`. In the Effect repo these are `packages/effect/src` and `packages/effect/ai-docs` at https://github.com/Effect-TS/effect. File paths below are relative to `node_modules/effect/`.
2. The v4 docs at https://effect.website/docs/v4 and the API reference at https://effect.website/docs/v4/api.
3. npm registry metadata (`npm view`) and the tarballs of `@effect/vitest`, `@effect/atom-react` and `@effect/platform-browser` at 4.2.0.
4. Chrome extension docs at https://developer.chrome.com for the service-worker rules.

Things I measured myself are marked **measured**. Things I could not confirm are marked **unverified**.

Repo layout: v4 is now the `main` branch of `Effect-TS/effect`, with packages `ai atom chat effect opentelemetry platform sql tools ui vitest` (`gh api repos/Effect-TS/effect/contents/packages`). `Effect-TS/effect-smol` still exists and describes itself as "Core libraries and experimental work for Effect v4". On npm, `effect`'s `latest` tag is `4.2.0` and `prev` is `3.22.6`.

---

## 1. Bundle size of a minimal program

**Measured.** I bundled four entry points against `effect@4.2.0` in a scratch directory, minified, as browser ESM. I used two bundlers: rolldown 1.3.4 (the version Vite 8.4.1 uses in this repo) and esbuild 0.25.12. Gzip is `gzip -9`.

| Entry | rolldown min | rolldown gzip | esbuild min | esbuild gzip |
|---|---|---|---|---|
| `a` `import { Effect } from "effect"`; `Effect.runFork(Effect.sync(...))` | 21.1 KB | **7.7 KB** | 180.6 KB | 63.1 KB |
| `a2` same, deep import `effect/Effect` | 21.1 KB | 7.6 KB | 28.3 KB | 10.4 KB |
| `b` `Schema.Struct` with 3 fields and `isMaxLength`, `decodeUnknownExit` (no fiber runtime) | 83.7 KB | **27.8 KB** | 357.4 KB | 118.6 KB |
| `b2` same, deep import `effect/Schema` | 83.5 KB | 27.7 KB | 79.1 KB | 27.7 KB |
| `c` `Effect` and `Schema.decodeUnknownEffect` per message | 94.5 KB | **31.4 KB** | 394.9 KB | 132.7 KB |
| `d` service-worker-like: `ManagedRuntime`, `Layer`, `Context.Service`, `Queue`, `PubSub`, `Stream`, `Schema` | 131.0 KB | **43.3 KB** | 482.0 KB | 161.0 KB |

What the numbers show:

- rolldown tree-shakes the `effect` barrel import. esbuild does not: with esbuild, importing from `"effect"` costs about 6× more than deep imports. `effect/package.json` declares `sideEffects` as only `./src/schema/SchemaJITCompiler/enable.ts` and `./dist/schema/SchemaJITCompiler/enable.js` (local `node_modules/effect/package.json`).
- `Schema` dominates the size. The smallest useful validator is about 28 KB gzip, whether or not the fiber runtime is included.
- Whether about 8 to 31 KB gzip is acceptable in a script injected into every page is a judgement call for #5. The primary sources give no size budget for content scripts.
- **Unverified:** what `@crxjs/vite-plugin` does when building the MAIN-world script, for example whether it shares chunks or uses a separate build. I measured standalone bundles only.

The official docs have no bundle-size page. The v4 guides index (https://effect.website/docs/v4/guides) lists none.

Schema JIT: `effect/schema/SchemaJITCompiler` generates decoders with `globalThis.Function(...)`. It is enabled only by importing `SchemaJITCompiler/enable`. It first probes `Function("return true")` and falls back to the interpreter if that throws (`src/schema/SchemaJITCompiler.ts`, marked `@stability unstable`). The only other `new Function` in `src/` is in `http-api/internal/httpApiSwagger.ts`. Core does not use `eval` by default.

## 2. Runtime setup per context, and service-worker constraints

**`ManagedRuntime`** (`src/ManagedRuntime.ts`, `@stability stable`; docs https://effect.website/docs/v4/runtime):

- `ManagedRuntime.make(layer, { memoMap? })` creates the runtime. "The layer is built lazily on first use and its context is cached for subsequent runs."
- The runtime exposes `runFork`, `runSync`, `runSyncExit`, `runCallback`, `runPromise`, `dispose()` and `disposeEffect`.
- Gotcha: "A failed layer build is also cached: subsequent runs return the same build failure without rebuilding the layer. For transient failures, retry inside the layer before passing it to `make`, or dispose the runtime and create a new one." The docs say the same thing.
- "A runtime cannot be reused after disposal."
- The bundled integration guide (`ai-docs/src/04_integration/10_managed-runtime.ts`) recommends one runtime per app. It shares a global `Layer.makeMemoMapUnsafe()` across `ManagedRuntime` instances "for memoization to work correctly across ManagedRuntime instances". It notes: "Use `runtime.runSync` for synchronous edges or `runtime.runCallback` for callback-only APIs."

**Chrome service-worker rules** (Chrome docs, not Effect):

- Chrome terminates the worker "After 30 seconds of inactivity". "Events and calls to extension APIs reset these timers". It also terminates when a single event or API call "takes longer than 5 minutes", or when a `fetch()` response "takes more than 30 seconds to arrive". "Any global variables you set will be lost if the service worker shuts down." (https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)
- Listeners "should be at the top level of the script and not be nested inside functions", because they are "registered synchronously on initial script execution, which enables Chrome to dispatch events to the service worker as soon as it starts." (https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/events)

**How these interact, from the Effect source:**

- `ManagedRuntime.make` is synchronous and builds nothing until first use, so creating it at top level does not delay synchronous `chrome.*.addListener` calls. A top-level listener can call `runtime.runFork(...)`, `runCallback` or `runPromise`. That is the "bridge" pattern from the integration guide.
- Nothing in Effect knows about service-worker termination. A restart re-evaluates the script, so the runtime and every in-memory `Ref`, `Queue` and `PubSub` start empty again. This follows from the Chrome rule above.
- **Unverified:** I found no Effect doc that mentions service workers, `chrome.*` or browser extensions. The docs landing page, the guides index and the runtime page all have none.
- Effect's default scheduler uses `setImmediate` when it exists, and otherwise `setTimeout(f, 0)` (`src/Scheduler.ts`). It has no `window` or `document` dependency, so it runs in a worker global. **Unverified:** I did not find out whether Effect's own timers (`Effect.sleep`) reset Chrome's idle timer. Per the Chrome doc, only events and extension API calls reset it.
- `@effect/platform-browser@4.2.0` has a `BrowserRuntime` module and IndexedDB modules. `IndexedDb.layerWindow` reads `window.indexedDB` and `window.IDBKeyRange` and "dies with a defect when they are unavailable" (`src/IndexedDb.ts` in that tarball). A service worker has no `window`, so that layer is not usable there as written. I did not run it in a service worker.

## 3. `Schema` for untrusted cross-context messages, with size bounds

Docs: https://effect.website/docs/v4/schema/introduction and https://effect.website/docs/v4/schema/filters. Source: `src/Schema.ts`, `src/SchemaAST.ts`.

- Decoders for `unknown` input are `Schema.decodeUnknownSync` (throws), `decodeUnknownExit`, `decodeUnknownEffect` and `decodeUnknownResult`. All take `ParseOptions`.
- `ParseOptions` (`SchemaAST.ts`):
  - `errors: "first"` (default) stops at the first error.
  - `onExcessProperty: "ignore"` (default) "strips unknown object keys", and `"error"` fails. **Measured:** `{a:"1",b:2}` decodes to `{"a":"1"}` by default and fails with `"error"`.
  - `disableChecks`, `concurrency` (sequential by default), and `reportInput`.
- Bound checks, all `@stability stable`, attached with `.check(...)`:
  - `isMaxLength`, `isMinLength` and `isBetweenLength` work on strings (UTF-16 units) and arrays.
  - `isMaxCodePoints` and `isBetweenCodePoints` count code points.
  - `isMaxSize` and `isBetweenSize` work on values with a `size` property.
  - `isMaxProperties`, `isBetweenProperties` and `isPropertyNames` work on objects.
- Schema.ts has no check that bounds a whole message's serialized byte size. I searched its `is*` exports for "byte", "size", "length" and "properties".
- **Measured:** checks run after the inner value is decoded. Decoding a 100,000-element array against `Schema.Array(Elem).check(Schema.isMaxLength(2))` ran the element filter 100,000 times before the length check rejected it (`effect@4.2.0`, Node 24.11.1). The filters doc says only that a filter "receives a decoded value". An array or string bound therefore does not stop the work of walking an oversized input.
- `Schema.Class`, `Schema.TaggedError` and `Struct` are used for message and payload types in the bundled examples (`ai-docs/src/04_integration/10_managed-runtime.ts`).

## 4. `Stream`, `PubSub` and `Queue` for broadcasting and ordering

Docs: https://effect.website/docs/v4/concurrency/pubsub, https://effect.website/docs/v4/concurrency/queue and https://effect.website/docs/v4/stream/creating. Source: `src/Queue.ts`, `src/PubSub.ts` and `src/Stream.ts`, all `@stability stable` except 6 unstable Stream exports.

- **Queue:** "hands each value to one consumer in offer order". Bounded queues can "suspend, drop, or slide". "Offers wait only when an open queue uses the `"suspend"` strategy" (`Queue.ts` module doc). One queue with one consuming fiber therefore processes items in arrival order.
- **PubSub:** bounded, dropping, sliding and unbounded variants. Only bounded "applies back pressure to publishers". Dropping `publish` returns `false`. Sliding evicts the oldest. Unbounded "can grow without limit". `subscribe` is scoped and "automatically unsubscribing when the scope ends" (PubSub docs).
- **Replay:** the docs page says "A subscriber only receives messages published while it is actively subscribed". The 4.2.0 source adds "optional replay buffers for late subscribers", passed as an option (`replay: 10` means the last 10 messages are replayed to new subscribers; `PubSub.ts`). The docs page does not mention replay.
- **Stream bridges:**
  - `Stream.fromQueue`, `Stream.fromPubSub` and `Stream.toPubSub`.
  - `Stream.broadcast` and `Stream.share`.
  - `Stream.callback(f, { bufferSize, strategy: "sliding" | "dropping" | "suspend" })`. Its default buffer is "unbounded". The callback runs in the stream's scope, so `acquireRelease` there can remove listeners.
  - `Stream.fromEventListener`, which "cannot backpressure the source. When a bounded `bufferSize` is full, additional events are dropped" (`Stream.ts`).
- The docs give no explicit ordering guarantee for PubSub fan-out. The only ordering statement I found is "offer order" in the Queue module doc. PubSub per-subscriber ordering is **unverified** from prose.

## 5. Official React integration

- The package is `@effect/atom-react@4.2.0`, "React bindings for the Effect Atom modules". It lives in `packages/atom/react` in Effect-TS/effect. Peer dependencies are `react >=19.0.0 <20.0.0`, `scheduler >=0.25.0 <0.29.0` and `effect ^4.2.0` (`npm view`). API reference: https://effect.website/docs/v4/api/atom-react. No `@effect/react` package exists (npm returns 404).
- Exports (tarball `src/`):
  - `Hooks`: `useAtomValue`, `useAtom`, `useAtomSet`, `useAtomMount`, `useAtomRefresh`, `useAtomSuspense`, `useAtomSubscribe`, `useAtomRef`, `useAtomInitialValues` and others.
  - `RegistryContext` and `RegistryProvider`.
  - `ReactHydration` and `ScopedAtom`.
- Every hook is tagged `@stability unstable`.
- The Atom core is in `effect` itself (`effect/reactivity`: `Atom`, `AtomRegistry`, `AsyncResult` and others), also `@stability unstable`.
  - `Atom.make` accepts a value, a read function, an `Effect` or a `Stream`. "Effect or Stream whose state is exposed as an `AsyncResult`".
  - `Atom.runtime(layer)` builds a Layer per registry, so atoms can use services.
  - `Atom.fn`, `Atom.family`, `Atom.subscriptionRef` and `Atom.toStream` are also available (`src/reactivity/Atom.ts`).
- The docs site has no React guide (https://effect.website/docs/v4/guides). The runtime page mentions React only as a framework that restricts the entry point, which is the case `ManagedRuntime` is for.
- An alternative also ships: `effect/ui`, "a frontend framework built on Effect" with Elm-style `init/update/view`. "Every `effect/ui` module is marked `@stability unstable`" (`ai-docs/src/90_ui/index.md`). It does not use React.

## 6. Testing: `@effect/vitest` vs `node:test`, and `TestClock`

- `@effect/vitest@4.2.0` has peer dependencies `effect ^4.2.0` and `vitest >=5.0.0 <6.0.0`. Its README says: "Vitest 5 supports Node.js `^22.12.0 || ^24.0.0 || >=26.0.0` and Vite 6.4 or later within majors 6, 7, and 8." This repo has Vite 8.4.1. It provides:
  - `it.effect`: "scoped test with test services such as `TestClock` and `TestConsole`"
  - `it.live`
  - `it.layer`, with `buildPerTest`
  - `it.prop`, which uses Schema arbitraries
  - `it.flakyTest`
- `TestClock` is imported from `effect/testing` (`src/testing/TestClock.ts`, `@stability stable`). "A wall clock that only moves forward when we adjust it manually". `TestClock.adjust("1 minute")` runs effects scheduled at or before the new time, and `TestClock.setTime` also exists. Fork the fiber under test first, for example with `Effect.forkChild` (https://effect.website/docs/v4/testing/testclock).
- **Without vitest:** the TestClock docs page provides it with `Effect.provide(TestClock.layer())` and runs examples with `Effect.runPromise` and `node:assert`. TestClock does not require vitest, so it can run under `node:test`. I did not run it under `node:test` myself, so that last step is **unverified**.
- Applied to Tracer's timers (2 s grace, 10 s timeout, 15 s expiry): any timer written as `Effect.sleep`, `Effect.timeout` or a `Schedule` reads the `Clock` service, so `TestClock.adjust("2 seconds")` and similar would drive it. That follows from the docs above. Timers made with raw `setTimeout` outside Effect are not controlled by TestClock.
- This repo's current `test` script is `node --test scripts/*.test.mjs` (`package.json`).

## 7. Wrapping callback or event Chrome APIs and `idb` as services

- **Services:** `Context.Service<Self, Shape>()("id")` with `static readonly layer = Layer.effect(...)` is the pattern shown in the bundled docs (`ai-docs/src/01_effect/03_services`, `ai-docs/src/04_integration/10_managed-runtime.ts`). For tests, a different `Layer` is provided instead (`ai-docs/src/09_testing/20_layer-tests.ts`).
- **One-shot callback APIs:** `Effect.callback((resume, signal) => ...)` integrates "APIs that complete through callbacks instead of returning a `Promise`". Call `resume` at most once. It can return a cleanup effect for interruption (`Effect.ts`, `@since 4.0.0`, stable). Promise-returning MV3 APIs fit `Effect.tryPromise`, which is **unverified** for any Chrome-specific notes.
- **Event APIs** (`chrome.runtime.onMessage`, `onConnect`, `port.onMessage`): use `Stream.callback`. Register the listener inside and remove it with `Effect.acquireRelease`. The `Stream.ts` doc example shows exactly this add/remove pattern. `Stream.fromEventListener` expects a DOM-style `addEventListener` target, which `chrome.events.Event` is not.
- **Service-worker conflict:** a listener registered from inside a running Stream is attached asynchronously, after the runtime starts the fiber, not "synchronously on initial script execution" (Chrome events doc). This is inferred from the two sources above and not tested in Chrome.
- **`idb`:** there is no Effect-specific guidance for the `idb` npm package. The alternative is `@effect/platform-browser`'s IndexedDB modules (`IndexedDb`, `IndexedDbDatabase`, `IndexedDbTable`, `IndexedDbVersion`, `IndexedDbQueryBuilder`). All 49 stability tags in those files are `@stability unstable`, and `layerWindow` needs `window` (see §2).

---

## Implications for Tracer

These are facts relevant to the decisions in #5. They are not decisions.

- **MAIN-world hook size:** under Vite 8 (rolldown), adding Effect costs about 7.7 KB gzip for the bare runtime and about 28 to 31 KB gzip once `Schema` is used. A whole service-worker-style program is about 43 KB gzip. If any context is built with esbuild instead, barrel imports cost about 6× more.
- **Service worker:** `ManagedRuntime` is lazy and synchronous to create, so it is compatible with top-level synchronous `addListener` calls. Listeners attached from inside `Stream.callback` run later. All Effect in-memory state is lost when Chrome kills the worker.
- **Failed layer builds stay cached** in a `ManagedRuntime` until it is disposed.
- **Size bounds:** Schema length checks run after nested decoding and do not limit the work spent on oversized input. No Schema check bounds a whole message's byte size. Excess keys are stripped by default.
- **Ordering and fan-out:** one `Queue` with one consumer gives arrival-order processing. `PubSub` subscribers see only messages published after they subscribe, unless the source-only `replay` option is used. Only bounded PubSub applies backpressure.
- **React and IndexedDB stability:** the official React path (`@effect/atom-react` and `effect/reactivity` Atom) is React 19-compatible but tagged unstable. The platform-browser IndexedDB modules are also unstable and tied to `window`.
- **Testing:** `@effect/vitest` needs Vitest 5, which is compatible with this repo's Vite 8. TestClock works without it through `Effect.provide(TestClock.layer())`, but only for timers written in Effect.

## Open (unverified)

- Whether `@crxjs/vite-plugin` splits or shares Effect between the content-script bundles and the other bundles.
- Whether Effect timers keep an MV3 service worker alive. The Chrome doc says only events and extension API calls reset the idle timer.
- Running TestClock under `node:test`. The docs show `Effect.runPromise` with no test runner, but I did not run it.
- Any Effect-authored guidance on Chrome extensions or service workers. I found none.
