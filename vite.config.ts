/// <reference types="vitest/config" />
import { crx } from '@crxjs/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import manifest from './manifest.config.ts'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    crx({
      manifest,
      // Page scripts run synchronously at document_start only as self-contained IIFEs (#4).
      contentScripts: { standaloneFiles: ['src/page/page-hook.ts', 'src/page/bridge.ts'] },
    }),
  ],
  // CRXJS HMR needs a fixed port the extension can reach
  server: { port: 5173, strictPort: true, cors: { origin: [/chrome-extension:\/\//] } },
  test: { environment: 'jsdom', setupFiles: ['./vitest.setup.ts'] },
})
