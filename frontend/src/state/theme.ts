export type ThemePref = 'system' | 'light' | 'dark'

const KEY = 'theme_pref_v1'

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY) as ThemePref | null
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch {}
  return 'system'
}

export function setThemePref(pref: ThemePref) {
  try { localStorage.setItem(KEY, pref) } catch {}
  applyTheme(pref)
}

export function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function getEffectiveTheme(pref: ThemePref): 'light' | 'dark' {
  if (pref === 'system') return systemPrefersDark() ? 'dark' : 'light'
  return pref
}

export function applyTheme(pref: ThemePref) {
  const eff = getEffectiveTheme(pref)
  document.documentElement.dataset.theme = eff
}

export function listenSystem(pref: ThemePref, cb: (eff: 'light' | 'dark') => void) {
  if (pref !== 'system' || typeof window === 'undefined' || !window.matchMedia) return () => {}
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  const handler = () => cb(mq.matches ? 'dark' : 'light')
  mq.addEventListener?.('change', handler)
  return () => mq.removeEventListener?.('change', handler)
}

