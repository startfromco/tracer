import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { crx } from '@crxjs/vite-plugin'
import manifest from './manifest.config.ts'

export default defineConfig({
  plugins: [react(), crx({ manifest })],
  // CRXJS HMR needs a fixed port the extension can reach
  server: { port: 5173, strictPort: true, cors: { origin: [/chrome-extension:\/\//] } },
})
