import { type FormEvent, useState } from 'react'
import { saveMatchPatternConfig } from '../storage/match-patterns'
import { SecondaryView } from './SecondaryView'

// shortcut: the walking skeleton's single Custom pattern input; the Match patterns ticket builds the page.
export function MatchPatternsPage({ onBack }: { onBack: () => void }) {
  const [pattern, setPattern] = useState('')

  function savePattern(event: FormEvent) {
    event.preventDefault()
    const custom = pattern.trim()
    if (custom) void saveMatchPatternConfig({ custom: [custom] })
  }

  return (
    <SecondaryView title="Match patterns" onBack={onBack}>
      <form onSubmit={savePattern}>
        <input
          aria-label="Custom pattern"
          placeholder="e.g. api.example.com/track"
          className="h-7 w-full bg-muted px-2 font-mono text-xs placeholder:text-muted-foreground"
          value={pattern}
          onChange={(event) => setPattern(event.target.value)}
        />
      </form>
    </SecondaryView>
  )
}
