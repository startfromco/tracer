import { ChevronDown, ChevronRight, Trash2, Upload, X } from 'lucide-react'
import { Dialog, Switch } from 'radix-ui'
import { type ChangeEvent, useRef, useState } from 'react'
import { parsePatternUpload, type UploadedApp } from '../domain/pattern-upload'
import { type AppConfig, updateMatchPatternConfig } from '../storage/match-patterns'
import { Button } from './ui/button'
import { cn, DIALOG, REVEAL, SECTION, SWITCH, SWITCH_THUMB } from './ui/cn'

const FILTER_THRESHOLD = 8
const COLLAPSE_GROUPS_THRESHOLD = 12

// In the file format, so its keys are `matchers` (SOURCE §6.3).
const SAMPLE = [
  {
    appName: 'Example shop',
    matchers: [
      { name: 'GA4', matchers: ['/g/collect'] },
      { name: 'Adobe Analytics', matchers: ['/b/ss/', '.omtrdc.net'] },
    ],
  },
]
const SAMPLE_HREF = `data:application/json,${encodeURIComponent(JSON.stringify(SAMPLE, null, 2))}`

const RULES = [
  'At most 100 KB (102,400 bytes of UTF-8).',
  'Plain JSON only: no comments or trailing commas.',
  'The root is one App object or a non-empty array of Apps.',
  'An App needs an appName (not blank, unique in the file) and matchers: a non-empty array of Pattern Groups.',
  'A Pattern Group needs a name (not blank, unique within its App) and matchers: a non-empty array of non-blank pattern strings. Repeated patterns in a group are dropped.',
  'Unknown keys are rejected.',
  'Any error rejects the whole file; nothing is saved.',
]

const patternCount = (app: UploadedApp) =>
  app.groups.reduce((total, group) => total + group.patterns.length, 0)

const updateApps = (update: (apps: AppConfig[]) => AppConfig[]) =>
  updateMatchPatternConfig((current) => ({ ...current, apps: update(current.apps ?? []) }))

/** Replaces same-named Apps in place, keeping their on/off state; new Apps start on. */
const mergeApps = (apps: AppConfig[], uploaded: UploadedApp[]) => {
  const byName = new Map(uploaded.map((app) => [app.appName, app]))
  const replaced = apps.map((app) => {
    const next = byName.get(app.appName)
    byName.delete(app.appName)
    return next ? { ...next, enabled: app.enabled } : app
  })
  return [...replaced, ...[...byName.values()].map((app) => ({ ...app, enabled: true }))]
}

/** Uploaded Apps and their Pattern Groups (SOURCE §6.3). */
export function UploadedApps({ apps }: { apps: AppConfig[] }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [pending, setPending] = useState<UploadedApp[]>()

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const result = parsePatternUpload(await file.text())
    setPending(undefined)
    if (!result.ok) return setErrors(result.errors)
    setErrors([])
    if (result.apps.some((app) => apps.some((a) => a.appName === app.appName)))
      setPending(result.apps)
    else await updateApps((current) => mergeApps(current, result.apps))
  }

  async function replace() {
    const uploaded = pending ?? []
    setPending(undefined)
    await updateApps((current) => mergeApps(current, uploaded))
  }

  const replacing = pending
    ?.filter((app) => apps.some((a) => a.appName === app.appName))
    .map((app) => app.appName)
    .join(', ')

  return (
    <section aria-label="Apps" className="mt-6">
      <header className={cn(SECTION, 'mb-2 flex items-center gap-1')}>
        <h2>
          Apps{' '}
          <span className="text-xs font-normal text-muted-foreground tabular-nums">
            {apps.length}
          </span>
        </h2>
        <span className="ml-auto" />
        <SampleDialog />
        <Button variant="primary" onClick={() => fileRef.current?.click()}>
          <Upload />
          Upload
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          aria-label="Upload Apps file"
          className="hidden"
          onChange={onFile}
        />
      </header>
      {errors.length > 0 && (
        <div role="alert" className="mb-2 border border-destructive p-3 text-xs">
          <p className="font-semibold text-destructive">The file was not saved:</p>
          <ul className="mt-1">
            {errors.map((error) => (
              <li key={error} className="break-all">
                {error}
              </li>
            ))}
          </ul>
        </div>
      )}
      {pending && (
        <div className="mb-2 flex items-center gap-2 bg-muted py-1 pr-1 pl-3 text-xs">
          <span className="flex-1">Replace {replacing}? Each App's on/off state is kept.</span>
          <Button onClick={() => setPending(undefined)}>Cancel</Button>
          <Button className="text-foreground" onClick={() => void replace()}>
            Replace
          </Button>
        </div>
      )}
      {apps.map((app) => (
        <AppRow key={app.appName} app={app} />
      ))}
    </section>
  )
}

function SampleDialog() {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button>Sample</Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-scrim fixed inset-0 z-50" />
        <Dialog.Content className={cn(DIALOG, 'top-8 max-h-[80vh] overflow-auto text-xs')}>
          <div className="flex items-center">
            <Dialog.Title className="text-sm font-medium">Apps file format</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="icon" className="ml-auto" aria-label="Close">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="mt-1 text-muted-foreground">
            Every rule an uploaded file must pass:
          </Dialog.Description>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            {RULES.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
          <pre className="mt-2 overflow-auto bg-background p-3 font-mono">
            {JSON.stringify(SAMPLE, null, 2)}
          </pre>
          <a
            href={SAMPLE_HREF}
            download="tracer-match-patterns.sample.json"
            className="mt-2 inline-block py-1 text-muted-foreground hover:text-foreground"
          >
            Download sample
          </a>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function AppRow({ app }: { app: AppConfig }) {
  const total = patternCount(app)
  const [open, setOpen] = useState(true)
  const [confirming, setConfirming] = useState(false)
  const [query, setQuery] = useState('')
  const filtering = query.trim() !== ''
  const needle = query.trim().toLowerCase()

  const groups = app.groups
    .map((group) =>
      !filtering || group.name.toLowerCase().includes(needle)
        ? group
        : { ...group, patterns: group.patterns.filter((p) => p.toLowerCase().includes(needle)) },
    )
    .filter((group) => group.patterns.length > 0)
  const visible = groups.reduce((sum, group) => sum + group.patterns.length, 0)

  const setEnabled = (enabled: boolean) =>
    void updateApps((apps) => apps.map((a) => (a.appName === app.appName ? { ...a, enabled } : a)))
  const remove = () => void updateApps((apps) => apps.filter((a) => a.appName !== app.appName))

  return (
    <section aria-label={`App ${app.appName}`} className="group relative border-b py-1.5">
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-1 text-left text-xs"
          onClick={() => setOpen(!open)}
        >
          {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          <span
            className={cn('truncate font-semibold', !app.enabled && 'text-muted-foreground')}
            title={app.appName}
          >
            {app.appName}
          </span>
          <span className="ml-auto text-muted-foreground tabular-nums">
            {total} {total === 1 ? 'pattern' : 'patterns'}
          </span>
        </button>
        {!confirming && (
          <Button
            variant="icon"
            aria-label={`Delete App ${app.appName}`}
            // Over the pattern count, so a hidden button leaves no gap before the switch.
            className={cn(
              'absolute top-1 right-10 bg-background hover:text-destructive focus-visible:opacity-100',
              REVEAL,
            )}
            onClick={() => setConfirming(true)}
          >
            <Trash2 />
          </Button>
        )}
        <Switch.Root
          checked={app.enabled}
          onCheckedChange={setEnabled}
          aria-label={`Enable ${app.appName}`}
          className={SWITCH}
        >
          <Switch.Thumb className={SWITCH_THUMB} />
        </Switch.Root>
      </div>
      {confirming && (
        <div role="alert" className="mt-2 flex flex-col gap-2 bg-muted p-3">
          <p>
            Delete App {app.appName} and its {total} {total === 1 ? 'pattern' : 'patterns'}? This
            can't be undone.
          </p>
          <div className="flex justify-end gap-1">
            {/* Focus lands on the safe choice; the trash button that had it is gone. */}
            <Button autoFocus onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={remove}>
              Delete
            </Button>
          </div>
        </div>
      )}
      {open && (
        <div className="pl-5">
          {total > FILTER_THRESHOLD && (
            <div className="my-1 flex items-center gap-2 border bg-background focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ring">
              <input
                type="search"
                aria-label={`Filter ${app.appName} patterns`}
                placeholder={`Filter ${total} patterns…`}
                className="h-6 min-w-0 flex-1 bg-transparent px-2 text-xs outline-none placeholder:text-muted-foreground"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {filtering && (
                <span className="pr-2 text-xs text-muted-foreground tabular-nums">
                  {visible} of {total}
                </span>
              )}
            </div>
          )}
          <ul aria-label={`${app.appName} groups`} className={cn(!app.enabled && 'opacity-50')}>
            {groups.map((group) => (
              <PatternGroupRow
                key={group.name}
                name={group.name}
                patterns={group.patterns}
                defaultOpen={total <= COLLAPSE_GROUPS_THRESHOLD}
                forceOpen={filtering}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function PatternGroupRow({
  name,
  patterns,
  defaultOpen,
  forceOpen,
}: {
  name: string
  patterns: string[]
  defaultOpen: boolean
  forceOpen: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const expanded = open || forceOpen
  return (
    <li>
      <button
        type="button"
        aria-expanded={expanded}
        className="flex min-h-6 w-full items-center gap-1 py-0.5 text-left text-xs"
        onClick={() => setOpen(!expanded)}
      >
        {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        <span className="font-semibold">{name}</span>
        <span className="ml-auto text-muted-foreground tabular-nums">{patterns.length}</span>
      </button>
      {expanded && (
        <ul className="pl-5">
          {patterns.map((pattern) => (
            <li key={pattern} className="break-all py-0.5 font-mono text-xs">
              {pattern}
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}
