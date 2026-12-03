import { useEffect, useState } from 'react'

const THEME_KEY = 'tracer:theme'

function initialDark(): boolean {
  const saved = localStorage.getItem(THEME_KEY)
  if (saved) return saved === 'dark'
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/** Light or dark, applied as `.dark` on the root element; only an explicit toggle is saved. */
export function useTheme() {
  const [dark, setDark] = useState(initialDark)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])
  function toggle() {
    localStorage.setItem(THEME_KEY, dark ? 'light' : 'dark')
    setDark(!dark)
  }
  return { dark, toggle }
}
