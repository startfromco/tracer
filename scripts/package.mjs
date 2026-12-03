// `pnpm package`: zip dist/ into .artifacts/tracer-<version>.zip (runs after `pnpm verify`).
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export function archivePath(packageVersion, manifestVersion) {
  if (manifestVersion !== packageVersion)
    throw new Error(
      `dist/manifest.json is ${manifestVersion} but package.json is ${packageVersion}; rebuild`,
    )
  return `.artifacts/tracer-${packageVersion}.zip`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const versionOf = (file) => JSON.parse(readFileSync(file, 'utf8')).version
  const out = resolve(archivePath(versionOf('package.json'), versionOf('dist/manifest.json')))
  mkdirSync('.artifacts', { recursive: true })
  rmSync(out, { force: true }) // zip would otherwise merge into an existing archive
  execFileSync('zip', ['-qrX', out, '.'], { cwd: 'dist', stdio: 'inherit' })
  console.log(`✔ ${out}`)
}
