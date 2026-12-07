import { Plus, Trash2 } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import {
  activePatterns,
  type MatchPatternConfig,
  onMatchPatternConfigChanged,
  readMatchPatternConfig,
  updateMatchPatternConfig,
} from '../storage/match-patterns'
import { SecondaryView } from './SecondaryView'
import { UploadedApps } from './UploadedApps'
import { Button } from './ui/button'
import { cn, REVEAL } from './ui/cn'

/** Custom patterns (SOURCE §6.2) and uploaded Apps (§6.3). Writes go straight to chrome.storage.local; every panel follows onChanged. */
export function MatchPatternsPage({ onBack }: { onBack: () => void }) {
  const [config, setConfig] = useState<MatchPatternConfig>()
  const [draft, setDraft] = useState('')

  useEffect(() => {
    let changed = false
    const stop = onMatchPatternConfigChanged((next) => {
      changed = true
      setConfig(next)
    })
    void readMatchPatternConfig().then((initial) => {
      if (!changed) setConfig(initial)
    })
    return stop
  }, [])

  const updateCustom = (update: (custom: string[]) => string[]) =>
    updateMatchPatternConfig((current) => {
      const custom = update(current.custom)
      return custom === current.custom ? current : { ...current, custom }
    })

  function addPattern(event: FormEvent) {
    event.preventDefault()
    const pattern = draft.trim()
    setDraft('')
    if (pattern)
      void updateCustom((custom) => (custom.includes(pattern) ? custom : [...custom, pattern]))
  }

  const deletePattern = (pattern: string) =>
    void updateCustom((custom) => custom.filter((p) => p !== pattern))

  return (
    <SecondaryView
      title="Match Patterns"
      onBack={onBack}
      aside={config && `${activePatterns(config).length} active`}
    >
      <form
        onSubmit={addPattern}
        className="flex items-center bg-field pr-1 focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ring"
      >
        <input
          aria-label="Custom Pattern"
          placeholder="e.g. api.example.com/track"
          className="h-9 min-w-0 flex-1 bg-transparent px-3 font-mono text-xs outline-none placeholder:text-muted-foreground"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button type="submit" variant="icon" className="size-7" aria-label="Add Custom Pattern">
          <Plus />
        </Button>
      </form>
      <ul className="mt-2">
        {config?.custom.map((pattern) => (
          <li key={pattern} className="group flex items-center gap-2 border-b py-1 last:border-b-0">
            <span className="min-w-0 flex-1 break-all font-mono text-xs">{pattern}</span>
            <Button
              variant="icon"
              aria-label={`Delete Custom Pattern ${pattern}`}
              className={cn(REVEAL, 'hover:text-destructive focus-visible:opacity-100')}
              onClick={() => deletePattern(pattern)}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      {config && <UploadedApps apps={config.apps ?? []} />}
    </SecondaryView>
  )
}
