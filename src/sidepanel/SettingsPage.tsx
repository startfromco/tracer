import { Switch } from 'radix-ui'
import { useEffect, useState } from 'react'
import { FOCUS_MODE_PERMISSIONS, isFocusModeTarget } from '../domain/focus-mode'
import {
  onRecordingSettingsChanged,
  type RecordingSettings,
  readRecordingSettings,
  saveRecordingSettings,
} from '../storage/recording-settings'
import { SecondaryView } from './SecondaryView'
import { Button } from './ui/button'
import { SECTION, SWITCH, SWITCH_THUMB } from './ui/cn'
import { usePermission } from './usePermission'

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
  const permitted = usePermission(FOCUS_MODE_PERMISSIONS, true)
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
      <section aria-labelledby="settings-recording">
        <h2 id="settings-recording" className={SECTION}>
          Recording
        </h2>
        <p className="mt-2 text-muted-foreground">
          Changes apply to Recordings you start afterwards.
        </p>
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
        {settings?.focusMode && !permitted && (
          <div
            role="alert"
            className="mt-2 flex items-center gap-2 border border-destructive px-3 py-2"
          >
            <p className="flex-1">
              Focus Mode is on but Chrome no longer allows it, so it won't engage.
            </p>
            <Button
              variant="outline"
              // Requested inside the click: Chrome only prompts in a user gesture.
              onClick={() =>
                void chrome.permissions.request(FOCUS_MODE_PERMISSIONS).catch(() => false)
              }
            >
              Grant permission
            </Button>
          </div>
        )}
        {denied && (
          <p role="alert" className="mt-2 border border-destructive px-3 py-2 text-xs">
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
    <div className="mt-3 flex items-center gap-3 border-t pt-3">
      <div className="flex-1">
        <p id={props.id} className="font-medium">
          {props.name}
        </p>
        <p className="text-muted-foreground">{props.description}</p>
      </div>
      <Switch.Root
        checked={props.checked}
        disabled={props.disabled}
        onCheckedChange={props.onCheckedChange}
        aria-labelledby={props.id}
        className={SWITCH}
      >
        <Switch.Thumb className={SWITCH_THUMB} />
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
        setExtensions(all.filter(isFocusModeTarget).sort((a, b) => a.name.localeCompare(b.name))),
      )
      .catch(() => setExtensions([]))
  }, [])
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset's legend can't sit in the row grid.
    <div role="group" aria-labelledby="focus-mode-keep" className="mt-3 border-t pt-3">
      <p id="focus-mode-keep" className="mb-1 font-medium">
        Keep enabled during Focus Mode
      </p>
      {extensions.map((ext) => (
        <label key={ext.id} className="flex items-center gap-2 py-1">
          <span className="flex-1 truncate" title={ext.name}>
            {ext.name}
          </span>
          <input
            type="checkbox"
            className="size-4 shrink-0 appearance-none border-2 border-outline bg-field checked:border-primary checked:bg-primary"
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
    </div>
  )
}
