import { create } from 'zustand'

export type ThemeMode = 'light' | 'dark'

const THEME_KEY = 'karigarkatha_theme_v1'

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // ignore storage error
  }
  return 'light'
}

export function applyThemeClass(mode: ThemeMode) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('dark', mode === 'dark')
  root.style.colorScheme = mode
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute('content', mode === 'dark' ? '#09090B' : '#EEF0EC')
  }
}

interface ThemeStore {
  theme: ThemeMode
  setTheme: (mode: ThemeMode) => void
  toggleTheme: () => void
}

const initialTheme = getInitialTheme()
applyThemeClass(initialTheme)

export const useThemeStore = create<ThemeStore>((set, get) => ({
  theme: initialTheme,
  setTheme: (mode) => {
    try {
      localStorage.setItem(THEME_KEY, mode)
    } catch {
      // ignore storage error
    }
    applyThemeClass(mode)
    set({ theme: mode })
  },
  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark'
    get().setTheme(next)
  },
}))
