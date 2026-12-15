'use client'
import { createContext, useContext, useState, useEffect } from 'react'
const LayoutContext = createContext(null)

// Color mode: the site tinted with one hue, in a dark or light flavor. Each
// key overrides the dark- or light-mode token of the same name; text and the
// green/red/gold/blue status colors stay as in plain dark or light.
//   dark:  deep hue backgrounds, pastel hue accent
//   light: white page, faint hue cards, the hue itself as the accent
const W = 'rgba(255,255,255,0.97)'
export const HUES = {
  red: { swatch: '#dc2626',
    dark:  { bg: '#2a1416', cardBg: '#3a1d20', rowAlt: '#321a1c', statsBg: '#220f11', highlight: '#4a2428', accent: '#f4a6a6', nav: 'rgba(36,17,19,0.96)' },
    light: { bg: '#ffffff', cardBg: '#fbeeee', rowAlt: '#f7e4e4', statsBg: '#f3dcdc', highlight: '#fde2e2', accent: '#b91c1c', nav: W } },
  green: { swatch: '#16a34a',
    dark:  { bg: '#11241a', cardBg: '#183324', rowAlt: '#152c20', statsBg: '#0c1c14', highlight: '#1f4030', accent: '#9fe0b8', nav: 'rgba(14,31,22,0.96)' },
    light: { bg: '#ffffff', cardBg: '#eef7f1', rowAlt: '#e3f1e8', statsBg: '#d9ecdf', highlight: '#dcf3e4', accent: '#15803d', nav: W } },
  blue: { swatch: '#2563eb',
    dark:  { bg: '#101d33', cardBg: '#172845', rowAlt: '#14233d', statsBg: '#0b1628', highlight: '#1f3457', accent: '#9cc0f5', nav: 'rgba(13,25,44,0.96)' },
    light: { bg: '#ffffff', cardBg: '#eef3fb', rowAlt: '#e3ebf7', statsBg: '#d9e3f3', highlight: '#dbe7fb', accent: '#1d4ed8', nav: W } },
  yellow: { swatch: '#eab308',
    dark:  { bg: '#29230e', cardBg: '#383015', rowAlt: '#312a12', statsBg: '#1f1a09', highlight: '#4a3f1b', accent: '#f5d77a', nav: 'rgba(35,30,12,0.96)' },
    light: { bg: '#ffffff', cardBg: '#fbf6e6', rowAlt: '#f6eed4', statsBg: '#f1e7c6', highlight: '#fdf1c7', accent: '#a16207', nav: W } },
  purple: { swatch: '#9333ea',
    dark:  { bg: '#1f1430', cardBg: '#2b1d42', rowAlt: '#26193a', statsBg: '#170e25', highlight: '#382755', accent: '#cdb0f5', nav: 'rgba(27,17,41,0.96)' },
    light: { bg: '#ffffff', cardBg: '#f4eefb', rowAlt: '#ebe2f7', statsBg: '#e3d7f3', highlight: '#ede0fb', accent: '#7e22ce', nav: W } },
  orange: { swatch: '#ea580c',
    dark:  { bg: '#2b1a0e', cardBg: '#3b2414', rowAlt: '#332011', statsBg: '#21130a', highlight: '#4d2f1a', accent: '#f8b27a', nav: 'rgba(37,22,12,0.96)' },
    light: { bg: '#ffffff', cardBg: '#fdf1e8', rowAlt: '#f9e6d8', statsBg: '#f5dcc9', highlight: '#fde3cf', accent: '#c2410c', nav: W } },
}
export function LayoutProvider({ children }) {
  const [theme, setThemeState] = useState('light') // 'light' | 'dark' | 'color'
  const [hue, setHueState] = useState('blue')
  const [colorDark, setColorDarkState] = useState(true) // color mode's own light/dark
  const [isMobile, setIsMobile] = useState(false)
  const [mobileOverride, setMobileOverride] = useState(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setThemeState(localStorage.getItem('fc-theme') || 'light')
    const savedHue = localStorage.getItem('fc-hue')
    if (savedHue && HUES[savedHue]) setHueState(savedHue)
    setColorDarkState(localStorage.getItem('fc-hue-mode') !== 'light')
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
  const toggleColorDark = () => {
    setColorDarkState(!colorDark)
    localStorage.setItem('fc-hue-mode', colorDark ? 'light' : 'dark')
  }
  const toggleLayout = () => {
    const next = effectiveMobile ? 'desktop' : 'mobile'
    setMobileOverride(next)
    localStorage.setItem('fc-layout', next)
  }

  const effectiveMobile = mobileOverride ? mobileOverride === 'mobile' : isMobile
  // dark color mode counts as dark for everything that checks `d`
  const d = theme === 'dark' || (theme === 'color' && colorDark)
  const tint = theme === 'color' ? HUES[hue][colorDark ? 'dark' : 'light'] : null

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
    if (!mounted) return
    document.body.style.background = tokens.bg
    // pop-ups and chart surfaces that sit outside the token props read these
    const root = document.documentElement.style
    root.setProperty('--fc-bg', tokens.bg)
    root.setProperty('--fc-card', tokens.cardBg)
    root.setProperty('--fc-rowalt', tokens.rowAlt)
    root.setProperty('--fc-highlight', tokens.highlight)
  }, [mounted, tokens.bg, tokens.cardBg, tokens.rowAlt, tokens.highlight])

  return (
    <LayoutContext.Provider value={{
      theme, hue, colorDark, d, effectiveMobile, isMobile, mobileOverride, mounted,
      toggleTheme, setTheme, setHue, toggleColorDark, toggleLayout,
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
