'use client'
import { createContext, useContext, useState, useEffect } from 'react'
const LayoutContext = createContext(null)

// Color mode: a dark theme tinted with one hue. Every key below overrides the
// dark-mode token of the same name; text, green/red/gold/blue stay as in dark.
export const HUES = {
  red:    { swatch: '#dc2626', bg: '#2a1416', cardBg: '#3a1d20', rowAlt: '#321a1c', statsBg: '#220f11', highlight: '#4a2428', accent: '#f4a6a6', nav: 'rgba(36,17,19,0.96)' },
  green:  { swatch: '#16a34a', bg: '#11241a', cardBg: '#183324', rowAlt: '#152c20', statsBg: '#0c1c14', highlight: '#1f4030', accent: '#9fe0b8', nav: 'rgba(14,31,22,0.96)' },
  blue:   { swatch: '#2563eb', bg: '#101d33', cardBg: '#172845', rowAlt: '#14233d', statsBg: '#0b1628', highlight: '#1f3457', accent: '#9cc0f5', nav: 'rgba(13,25,44,0.96)' },
  yellow: { swatch: '#eab308', bg: '#29230e', cardBg: '#383015', rowAlt: '#312a12', statsBg: '#1f1a09', highlight: '#4a3f1b', accent: '#f5d77a', nav: 'rgba(35,30,12,0.96)' },
  purple: { swatch: '#9333ea', bg: '#1f1430', cardBg: '#2b1d42', rowAlt: '#26193a', statsBg: '#170e25', highlight: '#382755', accent: '#cdb0f5', nav: 'rgba(27,17,41,0.96)' },
  orange: { swatch: '#ea580c', bg: '#2b1a0e', cardBg: '#3b2414', rowAlt: '#332011', statsBg: '#21130a', highlight: '#4d2f1a', accent: '#f8b27a', nav: 'rgba(37,22,12,0.96)' },
}
export function LayoutProvider({ children }) {
  const [theme, setThemeState] = useState('light') // 'light' | 'dark' | 'color'
  const [hue, setHueState] = useState('blue')
  const [isMobile, setIsMobile] = useState(false)
  const [mobileOverride, setMobileOverride] = useState(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setThemeState(localStorage.getItem('fc-theme') || 'light')
    const savedHue = localStorage.getItem('fc-hue')
    if (savedHue && HUES[savedHue]) setHueState(savedHue)
    setIsMobile(window.innerWidth <= 768)
    setMobileOverride(localStorage.getItem('fc-layout') || null)
    setMounted(true)
    const checkSize = () => setIsMobile(window.innerWidth <= 768)
    window.addEventListener('resize', checkSize)
    return () => window.removeEventListener('resize', checkSize)
  }, [])

  const setTheme = (next) => {
    setThemeState(next)
    localStorage.setItem('fc-theme', next)
  }
  // Light -> Dark -> Color -> Light
  const toggleTheme = () => setTheme(theme === 'light' ? 'dark' : theme === 'dark' ? 'color' : 'light')
  const setHue = (next) => {
    setHueState(next)
    localStorage.setItem('fc-hue', next)
    if (theme !== 'color') setTheme('color')
  }
  const toggleLayout = () => {
    const next = effectiveMobile ? 'desktop' : 'mobile'
    setMobileOverride(next)
    localStorage.setItem('fc-layout', next)
  }

  const effectiveMobile = mobileOverride ? mobileOverride === 'mobile' : isMobile
  // color mode is a tinted dark theme, so everything that checks `d` treats it as dark
  const d = theme !== 'light'
  const tint = theme === 'color' ? HUES[hue] : null

  // On a phone, lay the page out at a wider virtual width so the browser scales
  // the whole site down to fit: smaller text, charts and tables everywhere at
  // once, with fixed-position pieces and vw units still lining up. Raise this
  // for smaller, lower for larger (an iPhone 16, 393px, shows about 70% at 560).
  const PHONE_LAYOUT_WIDTH = 560
  useEffect(() => {
    if (!mounted) return
    const meta = document.querySelector('meta[name="viewport"]')
    if (!meta) return
    meta.setAttribute('content', effectiveMobile ? `width=${PHONE_LAYOUT_WIDTH}` : 'width=device-width, initial-scale=1')
  }, [mounted, effectiveMobile])

  // Compact tables on phones, and shrink any table still wider than its box so
  // it fits without sideways scrolling. Stops at 65% so text stays readable;
  // anything wider than that (the draft board) still scrolls.
  useEffect(() => {
    if (!mounted) return
    const root = document.documentElement
    root.classList.toggle('fc-compact', effectiveMobile)
    let frame = 0
    const fit = () => {
      frame = 0
      document.querySelectorAll('table').forEach(t => {
        if (t.parentElement.closest('table')) return
        t.style.zoom = ''
        if (!effectiveMobile) return
        const room = t.parentElement.clientWidth
        const need = t.scrollWidth
        if (room && need > room + 1) t.style.zoom = String(Math.max(0.65, Math.floor((room / need) * 100) / 100))
      })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(fit) }
    schedule()
    const watcher = new MutationObserver(schedule)
    watcher.observe(document.body, { childList: true, subtree: true, characterData: true })
    window.addEventListener('resize', schedule)
    return () => {
      watcher.disconnect()
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(frame)
    }
  }, [mounted, effectiveMobile])

  const tokens = {
    bg:        d ? '#1b202c'                : '#f4f1ec',
    text:      d ? '#f2ead8'                : '#0d2152',
    muted:     d ? 'rgba(242,234,216,0.6)'  : 'rgba(13,33,82,0.75)',
    border:    d ? 'rgba(242,234,216,0.16)' : 'rgba(13,33,82,0.14)',
    cardBg:    d ? '#252b39'                : '#ede9e2',
    rowAlt:    d ? '#212634'                : '#e8e4dc',
    statsBg:   d ? '#161a24'                : '#e4e0d8',
    highlight: d ? '#2e3546'                : '#e8edf5',
    green:     d ? '#6ee7b7'                : '#0d6e3f',
    red:       d ? '#f87171'                : '#9b1c1c',
    gold:      d ? '#fcd34d'                : '#92400e',
    blue:      d ? '#9db8dc'                : '#1e3a8a',
    // cream in dark mode, the site's navy in light -- for chrome accents (tabs, panel edges)
    accent:    d ? '#e8dcc0'                : '#0d2152',
    navBg:     d ? 'rgba(24,28,38,0.96)'    : 'rgba(244,241,236,0.97)',
  }
  if (tint) {
    ['bg', 'cardBg', 'rowAlt', 'statsBg', 'highlight', 'accent'].forEach(k => { tokens[k] = tint[k] })
    tokens.navBg = tint.nav
  }

  // page background behind everything (overscroll, gaps between sections)
  useEffect(() => {
    if (mounted) document.body.style.background = tokens.bg
  }, [mounted, tokens.bg])

  return (
    <LayoutContext.Provider value={{
      theme, hue, d, effectiveMobile, isMobile, mobileOverride, mounted,
      toggleTheme, setTheme, setHue, toggleLayout,
      ...tokens,
    }}>
      {children}
    </LayoutContext.Provider>
  )
}
export function useLayout() {
  const ctx = useContext(LayoutContext)
  if (!ctx) throw new Error('useLayout must be used inside LayoutProvider')
  return ctx
}
