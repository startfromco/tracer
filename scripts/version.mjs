// Conventional commit check (commit-msg) and SemVer bump (post-commit) for package.json.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const HEADER =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([\w./-]+\))?(!)?: \S/
// Messages git or tooling generates; let them through unchecked.
const EXEMPT = /^(Merge |Revert "|fixup! |squash! |amend! )/
const PATCH_TYPES = ['fix', 'perf', 'refactor', 'revert']
const VERSION = /("version":\s*")(\d+)\.(\d+)\.(\d+)(")/

export function isValid(message) {
  const header = message.split('\n')[0]
  return EXEMPT.test(header) || HEADER.test(header)
}

/** `!` or BREAKING CHANGE footer → major, feat → minor, PATCH_TYPES → patch, anything else → null (no bump). */
export function bumpType(message) {
  const m = message.match(HEADER)
  if (m?.[3] || /^BREAKING[ -]CHANGE: /m.test(message)) return 'major'
  if (m?.[1] === 'feat') return 'minor'
  return PATCH_TYPES.includes(m?.[1]) ? 'patch' : null
}

export function nextVersion(version, type) {
  const [major, minor, patch] = version.split('.').map(Number)
  if (type === 'major') return `${major + 1}.0.0`
  if (type === 'minor') return `${major}.${minor + 1}.0`
  if (type === 'patch') return `${major}.${minor}.${patch + 1}`
  return version
}

export function higherVersion(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  const i = x.findIndex((n, k) => n !== y[k])
  return i !== -1 && y[i] > x[i] ? b : a
}

/** Rewrites all three sides to the higher of ours/theirs so the version line never conflicts. */
export function alignVersions(base, ours, theirs) {
  const v = higherVersion(versionOf(ours), versionOf(theirs))
  return [base, ours, theirs].map((json) => setVersion(json, v))
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const versionOf = (json) => JSON.parse(json).version
const setVersion = (json, v) => json.replace(VERSION, `$1${v}$5`)

function check(file) {
  const message = readFileSync(file, 'utf8').replace(/^#.*$/gm, '').trim()
  if (isValid(message)) return
  console.error(`✖ Not a conventional commit: "${message.split('\n')[0]}"
  Use <type>[(scope)][!]: <description>
  bumps: feat → minor, fix|perf|refactor|revert → patch, ! or BREAKING CHANGE → major
  no bump: docs|style|test|build|ci|chore`)
  process.exit(1)
}

function bump() {
  const gitDir = git('rev-parse', '--git-dir')
  // Sequencer runs post-commit per picked commit; bumping there would rewrite history mid-rebase.
  if (
    ['rebase-merge', 'rebase-apply', 'CHERRY_PICK_HEAD'].some((p) => existsSync(`${gitDir}/${p}`))
  )
    return
  let parentJson
  try {
    parentJson = git('show', 'HEAD^:package.json')
  } catch {
    return // root commit or package.json new in this commit: keep the version as written
  }
  let base = versionOf(parentJson)
  // Merge commit: start from the higher parent so merging a branch never lowers the version.
  if (git('rev-list', '--parents', '-n1', 'HEAD').split(' ').length > 2)
    base = higherVersion(base, versionOf(git('show', 'HEAD^2:package.json')))
  const message = git('log', '-1', '--format=%B')
  const target = nextVersion(base, bumpType(message))
  // Idempotent: amending re-runs this hook and must land on the same version, not bump twice
  // (and an amend to a non-bumping type restores the parent's version).
  if (versionOf(git('show', 'HEAD:package.json')) === target) return

  // Edit only the version in the index and working tree so unstaged package.json edits stay unstaged.
  const blob = execFileSync('git', ['hash-object', '-w', '--stdin', '--path=package.json'], {
    input: `${setVersion(git('show', ':package.json'), target)}\n`,
    encoding: 'utf8',
  }).trim()
  git('update-index', '--cacheinfo', `100644,${blob},package.json`)
  writeFileSync('package.json', setVersion(readFileSync('package.json', 'utf8'), target))
  git('commit', '--amend', '--no-edit', '--no-verify')
  console.log(`✔ version → ${target}`)
}

// git merge driver for package.json (see .gitattributes); exit code = conflict count, as git expects.
function merge(base, ours, theirs) {
  const files = [base, ours, theirs]
  const aligned = alignVersions(...files.map((f) => readFileSync(f, 'utf8')))
  for (const [i, json] of aligned.entries()) writeFileSync(files[i], json)
  try {
    execFileSync('git', [
      'merge-file',
      '-L',
      'ours',
      '-L',
      'base',
      '-L',
      'theirs',
      ours,
      base,
      theirs,
    ])
  } catch (e) {
    process.exit(e.status)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, arg] = process.argv.slice(2)
  if (cmd === 'check') check(arg)
  else if (cmd === 'bump') bump()
  else if (cmd === 'merge') merge(...process.argv.slice(3))
  else throw new Error(`unknown command: ${cmd}`)
}
