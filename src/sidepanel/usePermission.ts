import { useEffect, useState } from 'react'

/** Whether `permissions` are granted, following grants and removals made anywhere in Chrome. */
export function usePermission(permissions: chrome.permissions.Permissions, initial = false) {
  const [granted, setGranted] = useState(initial)
  const key = JSON.stringify(permissions)
  useEffect(() => {
    const check = () =>
      chrome.permissions.contains(JSON.parse(key)).then(setGranted, () => setGranted(false))
    void check()
    chrome.permissions.onAdded.addListener(check)
    chrome.permissions.onRemoved.addListener(check)
    return () => {
      chrome.permissions.onAdded.removeListener(check)
      chrome.permissions.onRemoved.removeListener(check)
    }
  }, [key])
  return granted
}
