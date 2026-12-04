import { defineManifest } from '@crxjs/vite-plugin'
import pkg from './package.json' with { type: 'json' }

export default defineManifest({
  manifest_version: 3,
  name: 'Tracer',
  version: pkg.version,
  description: 'Capture network requests that match your rules and inspect them in a side panel.',
  action: { default_title: 'Open Tracer' },
  background: { service_worker: 'src/background/index.ts', type: 'module' },
  side_panel: { default_path: 'src/sidepanel/index.html' },
  permissions: ['debugger', 'scripting', 'sidePanel', 'storage', 'tabs', 'webRequest'],
  optional_permissions: ['management', 'contentSettings'],
  host_permissions: ['<all_urls>'],
})
