/// <reference types="vitest/config" />
import { crx } from '@crxjs/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import manifest from './manifest.config.ts'

export default defineConfig({
  plugins: [react(), crx({ manifest })],
  // CRXJS HMR needs a fixed port the extension can reach
  server: { port: 5173, strictPort: true, cors: { origin: [/chrome-extension:\/\//] } },
  test: { environment: 'jsdom', setupFiles: ['./vitest.setup.ts'] },
})
