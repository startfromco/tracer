# Tracer

Chrome extension (Manifest V3) that intercepts network requests matching user-defined matchers and shows them in a side panel.

## Develop

```sh
pnpm install
pnpm dev      # Vite + HMR, writes dist/
```

Load it: `chrome://extensions` → enable Developer mode → **Load unpacked** → pick `dist/`. Click the toolbar icon to open the side panel.

`pnpm build` typechecks and produces a production `dist/`.

## Layout

- `manifest.config.ts` — manifest source (version comes from `package.json`)
- `src/background/` — service worker
- `src/sidepanel/` — React side panel UI
