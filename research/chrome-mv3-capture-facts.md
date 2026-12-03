# Chrome MV3 API facts the capture pipeline depends on

Research for [#4](https://github.com/startfromco/tracer/issues/4) (map: #1). Checks the capture design in `SOURCE.md` §4–§5 and §11.3–§11.4 against current Chrome docs, Chromium source (`refs/heads/main`, fetched 2026-12-03), and `@crxjs/vite-plugin` 3.0.0 as installed in `node_modules`.

Verdict key: **Yes** = documented or confirmed in source. **Caveat** = works, with a constraint the design must handle. **Unverified** = no primary source found; not filled in from memory.

## 1. Per-tab side panel opened from an action click

**Verdict: Yes, with caveats.**

API shape:

- `chrome.sidePanel.setOptions({ tabId?, path?, enabled? }): Promise<void>`. With `tabId`, the options apply only to that tab. Without it, they set the default for every tab that has no specific settings. `enabled` defaults to `true`. — [sidePanel ref](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick })` defaults to `false`. — [sidePanel ref](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- `chrome.sidePanel.open({ tabId?, windowId? }): Promise<void>` (Chrome 116+). The docs say: "This may only be called in response to a user action." — [sidePanel ref](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- Also available: `sidePanel.close()` (Chrome 141+), `onOpened` (141+), `onClosed` (142+). — [sidePanel ref](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- Switching tabs: if the user moves to a tab where the panel is not enabled, the panel is hidden. It shows again on return to a tab where it was open. — [sidePanel ref](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)

Gotchas:

- **`open()` fails unless the tab already has an enabled panel with a path.** `SidePanelService::OpenSidePanelForTab` rejects with `"No active side panel for tabId: N"` when the resolved options lack `path` or have `enabled` false. With the panel disabled globally, `setOptions({tabId, path, enabled:true})` must reach the browser **before** `open()`. — [side_panel_service.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/extensions/api/side_panel/side_panel_service.cc)
- **Gesture check.** `SidePanelOpenFunction` returns ``"`sidePanel.open()` may only be called in response to a user gesture."`` when `user_gesture()` is false. It also needs at least one of `tabId`/`windowId`. — [side_panel_api.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/extensions/api/side_panel/side_panel_api.cc)
- **Gesture loss across `await`.** Developers report that any `await` before `open()`, even `await chrome.tabs.query()`, drops the gesture. This is community-reported only; no Chrome doc or Chromium comment states how long the gesture lasts in a service worker. **Unverified** against a primary source. — [chromium-extensions thread](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/qi2Hyi23uoE)
- **Safe ordering.** Call `setOptions(...)` without awaiting it, then `open(...)` synchronously in the same `action.onClicked` turn. `setOptions` responds synchronously in the browser (`RespondNow`). — [side_panel_api.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/extensions/api/side_panel/side_panel_api.cc)
  - That the two calls reach the browser in order is an inference from that code. **Unverified empirically.**
  - Google's own sample does the opposite: it awaits `open({tabId})` first, then `setOptions`. That only works because the sample's manifest default panel is enabled. With global `enabled:false` it would hit the "No active side panel" error above. — [cookbook.sidepanel-open](https://github.com/GoogleChrome/chrome-extensions-samples/blob/main/functional-samples/cookbook.sidepanel-open/service-worker.js)
- **`setOptions` does not validate `path`.** It is a TODO (crbug.com/40226489), so a typo fails silently. — [side_panel_api.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/extensions/api/side_panel/side_panel_api.cc)
- **Options start from the manifest.** When nothing is stored for the extension, `GetOptions` falls back to the manifest `side_panel.default_path`. Disabling globally therefore needs an explicit `setOptions({enabled:false})` on install/startup, as SOURCE §5.1 does. — [side_panel_service.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/extensions/api/side_panel/side_panel_service.cc)
  - Whether stored options survive a browser restart: **unverified**. They are held in a `panels_` map; persistence was not traced.

## 2. Non-blocking `webRequest` with `extraHeaders`, and `requestBody`

**Verdict: Yes.**

- In MV3, `webRequestBlocking` is policy-only, but non-blocking observation is still allowed. — [webRequest ref](https://developer.chrome.com/docs/extensions/reference/api/webRequest)
- `extraHeaders` is accepted on `onBeforeRequest`, `onBeforeSendHeaders`, `onSendHeaders`, `onHeadersReceived`, `onResponseStarted`, `onBeforeRedirect`, `onCompleted`, `onErrorOccurred` and `onAuthRequired`. — [webRequest ref](https://developer.chrome.com/docs/extensions/reference/api/webRequest)
  - Without it, `Cookie`, `Referer`, `Accept-Language`, `Accept-Encoding`, `Origin` (request) and `Set-Cookie`, `X-Frame-Options` (response) are not provided.
  - It is also needed to see CORS preflights.
  - Docs warn it "may have a negative impact on performance".
- Shapes:
  - `onSendHeaders.addListener(cb, filter, ["requestHeaders","extraHeaders"])`
  - `onCompleted.addListener(cb, filter, ["responseHeaders","extraHeaders"])`, whose details include `statusCode` and `statusLine`
  - `onBeforeRequest.addListener(cb, filter, ["requestBody"])` — [webRequest ref](https://developer.chrome.com/docs/extensions/reference/api/webRequest)
- `requestBody` is available on `onBeforeRequest` only, and only with `"requestBody"`. — [webRequest ref](https://developer.chrome.com/docs/extensions/reference/api/webRequest)
  - `formData` (`{[key]: string[]}`) is present only for POST bodies that are UTF-8 `multipart/form-data` or `application/x-www-form-urlencoded`.
  - `raw` (`UploadData[]` with `bytes: ArrayBuffer` or `file: string`) is present for PUT/POST bodies not parsed into `formData`.
  - `error` reports read failures.
- Gotchas:
  - Headers are not the final wire headers. Cache headers and `Authorization`, `Cache-Control`, `Host`, `Content-Length`, `Transfer-Encoding` are not provided on `onBeforeSendHeaders` (the page calls this list "not guaranteed to be complete or stable"). — [webRequest ref](https://developer.chrome.com/docs/extensions/reference/api/webRequest)
  - Any maximum `raw` size Chrome applies is **unverified**. SOURCE's own 256 KB cap is client-side.
  - Adding listeners dynamically (not top-level) is discouraged by the SW event guidance. The docs don't say what happens to late listeners when the worker restarts. — [SW events](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/events)
    - SOURCE re-attaches on reconnect, which covers this.
    - Sending a port message keeps the SW alive (Chrome 114+), but opening a port alone no longer resets the idle timer. The 20 s `ping` is therefore load-bearing. — [SW lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)

## 3. `scripting.registerContentScripts` (MAIN, allFrames, document_start, non-persistent) + `executeScript`

**Verdict: Yes.**

- `registerContentScripts([{ id, js, matches, allFrames, runAt: "document_start", world: "MAIN" | "ISOLATED", persistAcrossSessions: false, matchOriginAsFallback? }])`. — [scripting ref](https://developer.chrome.com/docs/extensions/reference/api/scripting)
  - `world` on `RegisteredContentScript` needs Chrome 102+. It defaults to `ISOLATED`.
  - `persistAcrossSessions` defaults to **true**, so Tracer must pass `false` explicitly.
  - `matches` is required.
  - `id` must not start with `_`.
  - Duplicate IDs reject the whole call ("no scripts are registered").
- `unregisterContentScripts(filter?)` with no filter removes all dynamic scripts. It does not remove already-injected code. — [scripting ref](https://developer.chrome.com/docs/extensions/reference/api/scripting)
- `executeScript({ target: { tabId, allFrames | frameIds | documentIds }, files, world, injectImmediately })` (`world` Chrome 95+, `injectImmediately` 102+). — [scripting ref](https://developer.chrome.com/docs/extensions/reference/api/scripting)
  - `injectImmediately` does not guarantee injection before page load.
- Gotchas:
  - Docs don't say whether registration affects already-open documents. **Unverified**, so SOURCE's retroactive `executeScript` is the right belt-and-braces.
  - Restricted URLs (non-extension schemes, the Web Store, other extensions' pages) are rejected via `PermissionsData::IsRestrictedUrl` with a "Cannot access…" error, so `executeScript` rejects and must be caught. — [permissions_data.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/extensions/common/permissions/permissions_data.cc)
  - In MAIN world the page's CSP applies to the injected script. — [content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts)
  - `about:blank` and `srcdoc` frames need `matchOriginAsFallback` (Chrome 119+) to be covered by `allFrames`. — [scripting ref](https://developer.chrome.com/docs/extensions/reference/api/scripting)

## 4. crxjs v3: standalone MAIN/ISOLATED files for dynamic registration

**Verdict: Yes, with caveats.** Source is `node_modules/@crxjs/vite-plugin@3.0.0/dist/index.mjs` and `index.d.mts` ([repo](https://github.com/crxjs/chrome-extension-tools)).

- `crx({ manifest, contentScripts: { standaloneFiles: ['src/content/page-hook.ts', 'src/content/bridge.ts'] } })` builds those files as **IIFE** bundles, "self-contained, no loader, all imports inlined". The type doc says this is "e.g. for `world: 'MAIN'`".
- **The files must be referenced somehow.** The doc says: "The files must still be listed in `manifest.content_scripts` (or used via `?script` / `?iife`)."
  - For dynamic-only registration, import them in the background: `import pageHookPath from '../content/page-hook.ts?script'`.
  - The resolver then types a listed `standaloneFiles` entry as `"iife"`, and in build the import resolves to the emitted file name. Pass that file name into `registerContentScripts({ js: [pageHookPath] })` and `executeScript({ files: [pageHookPath] })`.
  - Alternatives: `?iife`, or the `*.iife.ts` naming convention.
- **Do not use plain `?script` without `standaloneFiles`.** It defaults to `?script&loader`, an ESM loader that does an async dynamic `import()`. That breaks exact `document_start` timing. crxjs itself warns: "Use the .iife.ts/.iife.tsx/.iife.js naming convention or contentScripts.standaloneFiles for exact document_start timing".
- **Dev mode also bundles IIFEs.** It runs a Vite `build({ format: 'iife', inlineDynamicImports: true })` per script and live-reloads on change. HMR is not supported for MAIN world.
- **Dev-only side effect.** With `scripting` permission plus `host_permissions`, crxjs dev adds an IIFE reload-bridge content script that matches `host_permissions`, which here means `<all_urls>`. It runs on every page in dev builds only.
- `?script` imports are added to `web_accessible_resources` only when imported from a content script. Importing from the service worker does not expose them, which is not needed for `scripting` anyway.
- A real `vite build` of this setup has not been run here. **Unverified end-to-end.** Confirm in the scaffold ticket by checking that `dist/` has a single-file IIFE for each and no `import(` in it.

## 5. `chrome.debugger` full-page screenshots, `onDetach`, infobar

**Verdict: Yes, with caveats.**

- `chrome.debugger.attach({ tabId }, "1.3")`, then `sendCommand({ tabId }, "Page.captureScreenshot", { format: "png", captureBeyondViewport: true, fromSurface: true })` returns `{ data: base64 }`. — [debugger ref](https://developer.chrome.com/docs/extensions/reference/api/debugger), [CDP protocol JSON](https://github.com/ChromeDevTools/devtools-protocol/blob/master/json/browser_protocol.json)
  - The current protocol version is 1.3.
  - The `Page` domain is in the extension allow-list.
- In CDP, `captureBeyondViewport` (default false), `fromSurface` (default true) and `optimizeForSpeed` are all marked **experimental**. — [CDP protocol JSON](https://github.com/ChromeDevTools/devtools-protocol/blob/master/json/browser_protocol.json)
  - `quality` is "jpeg only", so SOURCE's `quality:100` with `png` is ignored and harmless.
- `onDetach(source, reason)` with `DetachReason` = `"target_closed" | "canceled_by_user"`. — [debugger ref](https://developer.chrome.com/docs/extensions/reference/api/debugger)
  - `target_closed` is the default reason. It is used when the agent host closes, for example when the tab closes, it navigates to a new process, or DevTools takes over (docs: onDetach fires when "Chrome DevTools is being invoked for the attached tab").
  - `canceled_by_user` is set only by `WarningUiDestroyed()`, meaning the infobar's Cancel. — [debugger_api.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/extensions/api/debugger/debugger_api.cc)
- Infobar: "\"<Extension>\" started debugging this browser", with a single Cancel button. — [generated_resources.grd](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/app/generated_resources.grd), [extension_dev_tools_infobar_delegate.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/extensions/api/debugger/extension_dev_tools_infobar_delegate.cc)
  - It is **browser-global** (`ShowGlobally` / `GlobalConfirmInfoBar`), not per-tab.
  - Cancel detaches **every** host of that extension.
  - It auto-closes 5 s after the last detach (`kAutoCloseDelay = base::Seconds(5)`).
  - It is suppressed only for policy-installed extensions or with `--silent-debugger-extension-api`.
- Attach restrictions: `"Cannot attach to this target."` (`kRestrictedError`). — [debugger_api.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/extensions/api/debugger/debugger_api.cc)
  - The check walks **every frame** in the page. Any frame that is WebUI, a restricted URL, or `chrome-extension://` of **another** extension blocks the attach, as do `file://` URLs without file access and policy-blocked hosts.
  - This confirms SOURCE's `captureVisibleTab` fallback for pages with another extension's iframe.
- Attaching from the service worker adds a SW keepalive with `kDoesNotTimeout` for the whole session (docs: Chrome 118+ "Active debugger sessions … keep the service worker alive"). — [debugger_api.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/extensions/api/debugger/debugger_api.cc), [SW lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)
- `debugger` **cannot** be optional; it is in the docs' exceptions table. — [permissions ref](https://developer.chrome.com/docs/extensions/reference/api/permissions)
- Behaviour when another client (DevTools) is already attached at attach time: **unverified**. The docs say only that `TargetInfo.attached` reports it.

## 6. Optional `management` / `contentSettings` via `permissions.request` from the side panel

**Verdict: Yes, with caveats.**

- Neither `management` nor `contentSettings` is in the "cannot be optional" list. That list is `debugger`, `declarativeNetRequest`, `devtools`, `geolocation`, `mdns`, `proxy`, `tts`, `ttsEngine`. — [permissions ref](https://developer.chrome.com/docs/extensions/reference/api/permissions)
- `chrome.permissions.request({ permissions: ["management","contentSettings"] }): Promise<boolean>` must run inside a user gesture. Both permissions must be declared in `optional_permissions`. — [permissions ref](https://developer.chrome.com/docs/extensions/reference/api/permissions)
  - The docs place no restriction on which extension page calls it, so a side-panel button click handler qualifies.
  - Call it directly in the click handler (no `await` first).
- `management.setEnabled(id, false)` (disable) needs no gesture and takes a simple path. — [management_api.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/extensions/browser/api/management/management_api.cc)
  - The disable reason is `DISABLE_BY_ANOTHER_EXTENSION`, which **persists across restarts**. This is why SOURCE's crash-safe restore is needed.
- Re-enabling is harder. The docs say setEnabled "in most cases … must be called in the context of a user gesture" and "may present the user with a native confirmation UI". — [management ref](https://developer.chrome.com/docs/extensions/reference/api/management), [management_api.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/extensions/browser/api/management/management_api.cc)
  - The enable path also rejects greylisted extensions, policy-must-remain-disabled ones, and extensions with unmet requirements.
  - Which exact cases need a gesture on enable: **unverified**.
  - The risk: Recording Stop (or SW-restart restore, which has no gesture) may fail to re-enable some extensions.
- `contentSettings.notifications.set({ primaryPattern: "<all_urls>", setting: "block" })` is valid; `<all_urls>` is an allowed pattern. `contentSettings.notifications.clear({})` removes only this extension's rules. — [contentSettings ref](https://developer.chrome.com/docs/extensions/reference/api/contentSettings)
  - How extension rules interact with the user's own site settings is not documented. **Unverified.**
  - Whether rules persist across restart is not documented. **Unverified.**

## Implications for Tracer

1. **Action click handler.** Keep the SOURCE design. In `action.onClicked`, call `sidePanel.setOptions({tabId, path:'…?tabId=N', enabled:true})` **without awaiting**, then `sidePanel.open({tabId})` in the same turn. Never `await` before `open`, and never call `open` before per-tab `setOptions` while the panel is disabled globally. Catch and log the `open` rejection.
2. **Install/startup.** Disable globally on `onInstalled`/`onStartup` (`setPanelBehavior({openPanelOnActionClick:false})` + `setOptions({enabled:false})`), because the manifest `default_path` otherwise enables it everywhere.
3. **webRequest capture.** Works as designed in MV3 without blocking. Pass `extraHeaders` on `onSendHeaders` and `onCompleted` to get `Cookie` and `Set-Cookie`. Treat headers as "best-effort, not wire-exact", which matches ADR-0002's preference for `pageHook` as the fallback. Keep the 20 s port `ping`, because an open port alone does not keep the SW alive.
4. **Dynamic content scripts.** Register with `persistAcrossSessions:false` explicitly (the default is true), plus `matchOriginAsFallback:true` if `about:blank` frames should be hooked. Use distinct stable IDs and unregister before re-registering, since duplicate IDs reject. Keep the retroactive `executeScript`, wrapped in try/catch.
5. **crxjs build.** List `page-hook.ts` and `bridge.ts` in `contentScripts.standaloneFiles`, and import them in the SW with `?script` to get their output paths. Verify the built output is IIFE with no `import(`. Expect a dev-only reload-bridge content script on all hosts.
6. **Snapshots.** The design holds.
   - `canceled_by_user` stops Snapshots; everything else is `target_closed`, so re-attach.
   - The infobar is global and its Cancel kills every Tracer debugger session, so tell the user that in the "Snapshots unavailable" copy.
   - Drop `quality:100`, which is a no-op for png.
   - `captureBeyondViewport` is experimental CDP, so keep the `captureVisibleTab` fallback.
   - Attaching keeps the SW alive for the whole Recording.
7. **Focus Mode.**
   - Optional `management` + `contentSettings` from a side-panel click works.
   - Disabling is safe. **Re-enabling may need a gesture or show a confirmation**, so call `setEnabled(true)` from the Stop click where possible and surface failures. SW-restart restore can't promise a full restore.
   - `debugger` stays required, as SOURCE says.
8. **Nothing in SOURCE §4–§5 or §11.3–§11.4 is impossible as written.** The open risks are the unverified items above: gesture lifetime across `await`, end-to-end crxjs output, and gesture needs on re-enable.
