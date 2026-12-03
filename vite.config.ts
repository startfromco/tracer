/// <reference types="vitest/config" />
import { crx } from '@crxjs/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import manifest from './manifest.config.ts'

const scriptPathStub: Plugin = {
  name: 'script-path-stub',
  enforce: 'pre',
  resolveId: (id) => (id.endsWith('?script') ? `\0${id}` : undefined),
  load: (id) =>
    id.endsWith('?script') ? `export default ${JSON.stringify(id.slice(1))}` : undefined,
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    // crx() under Vitest intermittently loses its ?script registry, so tests get a plain path instead.
    mode === 'test'
      ? scriptPathStub
      : crx({
          manifest,
          // Page scripts run synchronously at document_start only as self-contained IIFEs (#4).
          contentScripts: { standaloneFiles: ['src/page/page-hook.ts', 'src/page/bridge.ts'] },
        }),
  ],
  // CRXJS HMR needs a fixed port the extension can reach
  server: { port: 5173, strictPort: true, cors: { origin: [/chrome-extension:\/\//] } },
  test: { environment: 'jsdom', setupFiles: ['./vitest.setup.ts'] },
}))
