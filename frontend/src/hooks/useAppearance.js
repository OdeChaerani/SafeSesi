import { useSyncExternalStore } from 'react'

export const MIN_FONT_SIZE = 12
export const MAX_FONT_SIZE = 24
export const DEFAULT_FONT_SIZE = 16
const CHANGE_EVENT = 'safesesi-appearance-change'

function subscribe(listener) {
  window.addEventListener(CHANGE_EVENT, listener)
  return () => window.removeEventListener(CHANGE_EVENT, listener)
}

function save(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Tetap terapkan pilihan ketika penyimpanan browser tidak tersedia.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

const readTheme = () => document.documentElement.classList.contains('dark') ? 'dark' : 'light'
const readFontSize = () => {
  const scale = Number(document.documentElement.style?.getPropertyValue('--ss-text-scale')) || 1
  return Math.round(scale * DEFAULT_FONT_SIZE)
}

export function useThemePreference() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'light')
  const setTheme = (value) => {
    if (!['light', 'dark'].includes(value)) return
    document.documentElement.classList.toggle('dark', value === 'dark')
    save('safesesi-theme', value)
  }
  return { theme, setTheme }
}

export function useFontSizePreference() {
  const fontSize = useSyncExternalStore(subscribe, readFontSize, () => DEFAULT_FONT_SIZE)
  const setFontSize = (value) => {
    if (!Number.isInteger(value) || value < MIN_FONT_SIZE || value > MAX_FONT_SIZE) return
    document.documentElement.style.setProperty('--ss-text-scale', value / DEFAULT_FONT_SIZE)
    save('safesesi-font-size', String(value))
  }
  return { fontSize, setFontSize }
}
