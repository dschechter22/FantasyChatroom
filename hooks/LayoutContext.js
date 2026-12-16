'use client'
import { createContext, useContext, useState, useEffect } from 'react'
const LayoutContext = createContext(null)

// Color mode: the site tinted with one hue, in a dark or light flavor. Each
// key overrides the dark- or light-mode token of the same name; text and the
// green/red/gold/blue status colors stay as in plain dark or light.
//   dark:  deep hue backgrounds, pastel hue accent
//   light: white page, faint hue cards, the hue itself as the accent
export const HUES = {
  red: { swatch: '#dc2626',
    dark:  { bg: '#360e13', cardBg: '#4d161d', rowAlt: '#421319', statsBg: '#28090d', highlight: '#691f28', accent: '#ff8f8f', nav: 'rgba(48,12,17,0.96)' },
    light: { bg: '#ffffff', cardBg: '#fde4e4', rowAlt: '#fbd6d6', statsBg: '#f8c7c7', highlight: '#fecaca', accent: '#dc2626', nav: 'rgba(254,236,236,0.97)' } },
  green: { swatch: '#16a34a',
    dark:  { bg: '#082b18', cardBg: '#0e3f24', rowAlt: '#0b351e', statsBg: '#041f10', highlight: '#145632', accent: '#5ee89a', nav: 'rgba(7,38,21,0.96)' },
    light: { bg: '#ffffff', cardBg: '#dcf5e5', rowAlt: '#cbefd8', statsBg: '#bae8cb', highlight: '#bbf7d0', accent: '#119445', nav: 'rgba(230,248,237,0.97)' } },
  blue: { swatch: '#2563eb',
    dark:  { bg: '#0a1c44', cardBg: '#112b62', rowAlt: '#0e2453', statsBg: '#061332', highlight: '#183b80', accent: '#80b2ff', nav: 'rgba(9,25,60,0.96)' },
    light: { bg: '#ffffff', cardBg: '#e0ebff', rowAlt: '#cfe0ff', statsBg: '#bfd5ff', highlight: '#c7dbff', accent: '#2563eb', nav: 'rgba(233,241,255,0.97)' } },
  yellow: { swatch: '#eab308',
    dark:  { bg: '#302704', cardBg: '#463907', rowAlt: '#3b3005', statsBg: '#211b02', highlight: '#5f4d0b', accent: '#ffd84a', nav: 'rgba(43,35,4,0.96)' },
    light: { bg: '#ffffff', cardBg: '#fff5c7', rowAlt: '#ffeeaa', statsBg: '#ffe68c', highlight: '#fde68a', accent: '#a86e00', nav: 'rgba(255,249,219,0.97)' } },
  purple: { swatch: '#9333ea',
    dark:  { bg: '#240e44', cardBg: '#34175e', rowAlt: '#2c1350', statsBg: '#180831', highlight: '#48217e', accent: '#c99bff', nav: 'rgba(32,12,61,0.96)' },
    light: { bg: '#ffffff', cardBg: '#f1e4ff', rowAlt: '#e7d4ff', statsBg: '#dcc3ff', highlight: '#e9d5ff', accent: '#9333ea', nav: 'rgba(245,236,255,0.97)' } },
  orange: { swatch: '#ea580c',
    dark:  { bg: '#381805', cardBg: '#50240a', rowAlt: '#441e07', statsBg: '#281002', highlight: '#6d320f', accent: '#ffa25e', nav: 'rgba(50,21,4,0.96)' },
    light: { bg: '#ffffff', cardBg: '#ffead9', rowAlt: '#ffdcc0', statsBg: '#ffcda6', highlight: '#fed7aa', accent: '#ea580c', nav: 'rgba(255,241,230,0.97)' } },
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
