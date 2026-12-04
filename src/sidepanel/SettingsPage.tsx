import { Switch } from 'radix-ui'
import { useEffect, useState } from 'react'
import { FOCUS_MODE_PERMISSIONS } from '../domain/focus-mode'
import {
  onRecordingSettingsChanged,
  type RecordingSettings,
  readRecordingSettings,
  saveRecordingSettings,
} from '../storage/recording-settings'
import { SecondaryView } from './SecondaryView'

/** The stored Recording settings, following changes from any panel; undefined until read. */
export function useRecordingSettings(): RecordingSettings | undefined {
  const [settings, setSettings] = useState<RecordingSettings>()
  useEffect(() => {
    let changed = false
    const stop = onRecordingSettingsChanged((next) => {
      changed = true
      setSettings(next)
    })
    void readRecordingSettings().then((initial) => {
      if (!changed) setSettings(initial)
    })
    return stop
  }, [])
  return settings
}

/** Settings (SOURCE §14.1): the Recording card. */
export function SettingsPage({ onBack }: { onBack: () => void }) {
  const settings = useRecordingSettings()
  const [denied, setDenied] = useState(false)
  const setFocusMode = (focusMode: boolean) => {
    setDenied(false)
    if (!focusMode) return void saveRecordingSettings({ focusMode })
    // Requested before any await: Chrome only prompts inside the user gesture.
    void chrome.permissions
      .request(FOCUS_MODE_PERMISSIONS)
      .catch(() => false)
      .then((granted) => (granted ? saveRecordingSettings({ focusMode }) : setDenied(true)))
  }
  return (
    <SecondaryView title="Settings" onBack={onBack}>
      <section aria-labelledby="settings-recording" className="border p-3">
        <h2 id="settings-recording" className="font-semibold">
          Recording
        </h2>
        <p className="text-muted-foreground">Changes apply to Recordings you start afterwards.</p>
        <SettingSwitch
          id="settings-snapshots"
          name="Record Snapshots"
          description="Saves a full-page image when a Recording starts and on each new page."
          checked={settings?.snapshots ?? false}
          disabled={!settings}
          onCheckedChange={(snapshots) => void saveRecordingSettings({ snapshots })}
        />
        <SettingSwitch
          id="settings-focus-mode"
          name="Focus Mode"
          description="Turns off your other extensions and blocks site notifications while a Recording runs."
          checked={settings?.focusMode ?? false}
          disabled={!settings}
          onCheckedChange={setFocusMode}
        />
        {settings?.focusMode && (
          <FocusModeExclusions excluded={settings.focusModeExcludedExtensionIds} />
        )}
        {denied && (
          <p role="alert" className="mt-2 border border-destructive p-2 text-xs">
            Focus Mode needs permission to manage your extensions and site notifications. It stays
            off until you allow it.
          </p>
        )}
      </section>
    </SecondaryView>
  )
}

export function SettingSwitch(props: {
  id: string
  name: string
  description: string
  checked: boolean
  disabled?: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <div className="mt-2 flex items-center gap-2 border-t pt-2">
      <div className="flex-1">
        <p id={props.id} className="font-semibold">
          {props.name}
        </p>
        <p className="text-muted-foreground">{props.description}</p>
      </div>
      <Switch.Root
        checked={props.checked}
        disabled={props.disabled}
        onCheckedChange={props.onCheckedChange}
        aria-labelledby={props.id}
        className="h-4 w-7 shrink-0 bg-input p-0.5 data-[state=checked]:bg-primary"
      >
        <Switch.Thumb className="block size-3 bg-background transition-transform data-[state=checked]:translate-x-3 motion-reduce:transition-none" />
      </Switch.Root>
    </div>
  )
}

/** The extensions Focus Mode may turn off (SOURCE §11.4), each with a box to keep it on. */
function FocusModeExclusions({ excluded }: { excluded: string[] }) {
  const [extensions, setExtensions] = useState<chrome.management.ExtensionInfo[]>([])
  useEffect(() => {
    void chrome.management
      .getAll()
      .then((all) =>
        setExtensions(
          all
            .filter(
              (ext) =>
                ext.type === 'extension' &&
                ext.enabled &&
                ext.mayDisable &&
                ext.id !== chrome.runtime.id,
            )
            .sort((a, b) => a.name.localeCompare(b.name)),
        ),
      )
      .catch(() => setExtensions([]))
  }, [])
  return (
    <fieldset className="mt-2 bg-muted p-2">
      <legend className="float-left mb-1 w-full font-semibold">
        Keep enabled during Focus Mode
      </legend>
      {extensions.map((ext) => (
        <label key={ext.id} className="flex items-center gap-2 py-0.5">
          <span className="flex-1 truncate">{ext.name}</span>
          <input
            type="checkbox"
            className="shrink-0"
            checked={excluded.includes(ext.id)}
            onChange={(event) =>
              void saveRecordingSettings({
                focusModeExcludedExtensionIds: event.target.checked
                  ? [...excluded, ext.id]
                  : excluded.filter((id) => id !== ext.id),
              })
            }
          />
        </label>
      ))}
    </fieldset>
  )
}
