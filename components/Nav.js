'use client'
import { useState, useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { useLayout, HUES } from '../hooks/LayoutContext'
import { SECTIONS, sectionHasPath } from '../lib/nav'

// Self-contained so it can sit in the nav without any of the sportsbook
// page's state -- hits the same admin-sync proxy the Sportsbook page's own
// "Sync Live From ESPN Now" button uses, letting the current week's real
// ESPN scores land without digging into Sportsbook -> Props -> admin first.
// Pages that load league data listen for this and re-fetch.
export const SYNC_EVENT = 'fc:espn-synced'
const AUTO_KEY = 'fc:lastAutoSync'
const AUTO_GAP_MS = 10 * 60 * 1000
let autoRun = null // shared by every mount of the button (dev double-mounts, page changes)

function SyncEspnButton({ muted, border }) {
  const [status, setStatus] = useState('idle') // idle | auto | working | done | error
  const [msg, setMsg] = useState('')

  // Keep the site current on its own: on page load, quietly run the sync if
  // this browser hasn't in the last 10 minutes (the server throttles too).
  useEffect(() => {
    if (!autoRun) {
      let last = 0
      try { last = Number(localStorage.getItem(AUTO_KEY)) || 0 } catch {}
      if (Date.now() - last < AUTO_GAP_MS) return
      try { localStorage.setItem(AUTO_KEY, String(Date.now())) } catch {}
      autoRun = fetch('/api/auto-sync', { cache: 'no-store' })
        .then(r => r.json())
        .then(data => {
          // a page that re-fetches on its own calls preventDefault(); otherwise offer a reload
          const handled = data.ran && data.ok ? !window.dispatchEvent(new Event(SYNC_EVENT, { cancelable: true })) : true
          return { ...data, handled }
        })
        .catch(() => ({}))
        .finally(() => setTimeout(() => { autoRun = null }, 0))
    }
    let alive = true
    setStatus('auto')
    autoRun.then(data => {
      if (!alive) return
      setStatus(data.ran && data.ok ? (data.handled ? 'done' : 'fresh') : 'idle')
      setMsg(data.ran ? (data.ok ? `Auto-synced week ${data.week}` : `Auto-sync: ${data.errors?.[0] || 'failed'}`) : '')
      setTimeout(() => { if (alive) setStatus(s => (s === 'done' ? 'idle' : s)) }, 4000)
      setTimeout(() => { if (alive) setStatus(s => (s === 'fresh' ? 'idle' : s)) }, 20000)
    })
    return () => { alive = false }
  }, [])

  const run = async () => {
    if (status === 'fresh') { window.location.reload(); return }
    if (status === 'working' || status === 'auto') return
    setStatus('working')
    setMsg('')
    try {
      const res = await fetch('/api/sportsbook-admin-sync', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok || data.error) {
        setStatus('error')
        setMsg(data.error || `HTTP ${res.status}`)
      } else if (data.errors?.length) {
        setStatus('error')
        setMsg(`${data.errors.length} error(s)`)
      } else {
        setStatus('done')
        setMsg(`Week ${data.week} synced`)
        window.dispatchEvent(new Event(SYNC_EVENT, { cancelable: true }))
      }
    } catch (e) {
      setStatus('error')
      setMsg(e.message || 'Failed')
    }
    setTimeout(() => { setStatus('idle'); setMsg('') }, 6000)
  }

  const label = status === 'fresh' ? 'New data ↻' : status === 'auto' ? 'Updating…' : status === 'working' ? 'Syncing…' : status === 'done' ? 'Synced ✓' : status === 'error' ? 'Sync failed' : 'Sync ESPN'

  return (
    <button
      onClick={run}
      disabled={status === 'working' || status === 'auto'}
      className="fc-btn"
      title={status === 'fresh' ? 'ESPN data was just refreshed in the background. Click to reload this page.' : msg || 'Pull the current week\'s live scores from ESPN'}
      style={{ color: status === 'error' ? '#c0392b' : status === 'done' || status === 'fresh' ? '#2a9d5c' : muted, borderColor: border }}
    >
      {label}
    </button>
  )
}

export default function Nav() {
  const pathname = usePathname()
  const { d, theme, hue, setHue, colorDark, toggleColorDark, effectiveMobile, text, muted, border, toggleTheme, toggleLayout, navBg, cardBg, bg } = useLayout()
  const [menuOpen, setMenuOpen] = useState(false)
  const [openMenu, setOpenMenu] = useState(null)     // desktop dropdown
  const [openGroup, setOpenGroup] = useState(null)   // mobile accordion
  const rowRef = useRef(null)

  const dropBg = d ? 'var(--fc-card)' : theme === 'color' ? '#ffffff' : '#faf8f5'
  const activeBorder = d ? '#e8dcc0' : '#0d2152'
  // the sportsbook keeps its bet slip pinned to the bottom edge
  const fabBottom = pathname === '/sportsbook' ? 96 : 20

  // Open whichever accordion section holds the current page, so the mobile
  // menu lands on something recognisable rather than fully collapsed.
  useEffect(() => {
    const s = SECTIONS.find(x => x.items && sectionHasPath(x, pathname))
    setOpenGroup(s ? s.label : null)
  }, [pathname])

  // A desktop dropdown closes on an outside click or Escape.
  useEffect(() => {
    if (!openMenu) return
    const onDown = e => { if (!rowRef.current?.contains(e.target)) setOpenMenu(null) }
    const onKey = e => { if (e.key === 'Escape') setOpenMenu(null) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [openMenu])

  const closeAll = () => { setMenuOpen(false); setOpenMenu(null) }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Inter:wght@300;400;500&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        /* Anchor links from the 2026-27 menu land under the fixed nav without
           this, since the bar floats above the document. */
        [id] { scroll-margin-top: 104px; }

        .fc-nav { position: fixed; top: 0; left: 0; right: 0; z-index: 100; background: ${navBg}; border-bottom: 1px solid ${border}; backdrop-filter: blur(12px); font-family: 'Inter', sans-serif; }

        .fc-nav-top { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; gap: 8px; }

        .fc-logo { font-family: 'Playfair Display', serif; font-size: 16px; font-weight: 400; color: ${text}; text-decoration: none; flex-shrink: 0; }

        .fc-controls { display: flex; gap: 6px; align-items: center; flex-shrink: 0; }

        .fc-btn { background: none; border: 1px solid ${border}; color: ${muted}; padding: 5px 10px; cursor: pointer; font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; font-family: 'Inter', sans-serif; font-weight: 500; white-space: nowrap; }

        /* Desktop row. Overflow stays visible so dropdowns can escape it, and
           the labels tighten a little to keep seven items on one line. */
        .fc-link-row { display: flex; align-items: stretch; border-top: 1px solid ${border}; padding: 0 12px; }

        .fc-item { position: relative; flex-shrink: 0; }

        .fc-link, .fc-trigger { color: ${muted}; text-decoration: none; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; font-weight: 400; padding: 10px 11px; white-space: nowrap; border-bottom: 2px solid transparent; display: flex; align-items: center; gap: 5px; background: none; border-top: 0; border-left: 0; border-right: 0; font-family: 'Inter', sans-serif; cursor: pointer; }
        .fc-link.active, .fc-trigger.active { color: ${text}; font-weight: 600; border-bottom: 2px solid ${activeBorder}; }
        .fc-link:hover, .fc-trigger:hover { color: ${text}; }

        .fc-caret { font-size: 7px; opacity: 0.55; }
        .fc-trigger[aria-expanded="true"] .fc-caret { opacity: 1; }

        /* Dropdown panel. Single column — no menu runs past seven items, and a
           second column would force left-right scanning for no gain. */
        .fc-drop { position: absolute; top: 100%; left: 0; min-width: 200px; background: ${dropBg}; border: 1px solid ${border}; box-shadow: 0 10px 30px rgba(0,0,0,${d ? '0.5' : '0.12'}); padding: 5px 0; z-index: 110; }
        .fc-drop a { display: block; padding: 9px 18px; color: ${muted}; text-decoration: none; font-size: 11px; letter-spacing: 0.09em; text-transform: uppercase; white-space: nowrap; }
        .fc-drop a:hover { color: ${text}; background: ${d ? 'rgba(255,255,255,0.05)' : 'rgba(13,33,82,0.05)'}; }
        .fc-drop a.active { color: ${text}; font-weight: 600; }

        /* Phones: a thumb-reach button bottom right opens the menu as a sheet.
           Sizes are large because phones lay the site out 560px wide and scale
           it down. One font size for every row, headings and pages alike. */
        .fc-fab { display: none; position: fixed; right: 20px; bottom: calc(${fabBottom}px + env(safe-area-inset-bottom)); z-index: 170; width: 76px; height: 76px; border-radius: 50%; border: 2px solid ${'var(--fc-bg)'}; background: ${activeBorder}; color: ${'var(--fc-bg)'}; font-size: 32px; line-height: 1; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 8px 24px rgba(0,0,0,0.35); }
        .fc-backdrop { position: fixed; inset: 0; z-index: 160; background: rgba(0,0,0,0.45); }
        .fc-sheet { position: fixed; left: 0; right: 0; bottom: 0; z-index: 165; max-height: 78vh; overflow-y: auto; overscroll-behavior: contain; background: ${dropBg}; border-top: 1px solid ${border}; border-radius: 18px 18px 0 0; box-shadow: 0 -10px 30px rgba(0,0,0,0.3); padding: 8px 0 calc(${fabBottom + 96}px + env(safe-area-inset-bottom)); font-family: 'Inter', sans-serif; }
        .fc-sheet a, .fc-sheet-group { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 60px; padding: 14px 24px; border: 0; border-bottom: 1px solid ${border}; background: none; color: ${muted}; text-decoration: none; text-align: left; font-family: 'Inter', sans-serif; font-size: 18px; line-height: 1.3; letter-spacing: 0.08em; text-transform: uppercase; font-weight: 400; cursor: pointer; }
        .fc-sheet a.active, .fc-sheet-group.has-active { color: ${text}; font-weight: 600; }
        .fc-sheet-sub a { padding-left: 48px; background: ${d ? 'rgba(255,255,255,0.03)' : 'rgba(13,33,82,0.03)'}; }
        .fc-sheet .fc-btn { font-size: 14px; padding: 10px 14px; }
        .fc-sheet .fc-caret { font-size: 12px; }

        @media (max-width: 900px) {
          .fc-link-row { display: none; }
          .fc-fab { display: flex; }
        }

        ${effectiveMobile ? `
          .fc-link-row { display: none !important; }
          .fc-fab { display: flex !important; }
          .fc-nav .fc-logo { font-size: 22px; }
          .fc-nav .fc-btn { font-size: 14px; padding: 8px 14px; }
        ` : ''}

        ${!effectiveMobile ? `
          .fc-link-row { display: flex !important; }
          .fc-fab, .fc-sheet, .fc-backdrop { display: none !important; }
        ` : ''}
      `}</style>

      <nav className="fc-nav">
        <div className="fc-nav-top">
          <a href="/" className="fc-logo">Fantasy Chatroom</a>
          <div className="fc-controls">
            <button onClick={toggleTheme} className="fc-btn" title="Cycle light, dark and color mode">{theme === 'light' ? 'Dark' : theme === 'dark' ? 'Color' : 'Classic'}</button>
            {theme === 'color' && (
              <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                <button onClick={toggleColorDark} className="fc-btn" title="Light or dark color mode">{colorDark ? 'Light' : 'Dark'}</button>
                {Object.entries(HUES).map(([k, h]) => (
                  <button key={k} onClick={() => setHue(k)} title={k[0].toUpperCase() + k.slice(1)} aria-label={`${k} color mode`}
                    style={{ width: effectiveMobile ? '22px' : '16px', height: effectiveMobile ? '22px' : '16px', borderRadius: '50%', background: h.swatch, cursor: 'pointer', padding: 0,
                      border: hue === k ? `2px solid ${text}` : `1px solid ${border}`, boxShadow: hue === k ? `0 0 0 2px ${bg}` : 'none' }} />
                ))}
              </div>
            )}
            <button onClick={toggleLayout} className="fc-btn">{effectiveMobile ? 'Desktop' : 'Mobile'}</button>
          </div>
        </div>

        {/* Desktop */}
        <div className="fc-link-row" ref={rowRef}>
          {SECTIONS.map(section => {
            const active = sectionHasPath(section, pathname)
            if (!section.items) {
              return (
                <div className="fc-item" key={section.href} style={section.href === '/export' ? { display: 'flex', alignItems: 'center', gap: '8px' } : undefined}>
                  <a href={section.href} className={`fc-link${active ? ' active' : ''}`}>{section.label}</a>
                  {section.href === '/export' && <SyncEspnButton muted={muted} border={border} />}
                </div>
              )
            }
            const open = openMenu === section.label
            return (
              <div className="fc-item" key={section.label}>
                <button
                  className={`fc-trigger${active ? ' active' : ''}`}
                  aria-expanded={open}
                  aria-haspopup="true"
                  onClick={() => setOpenMenu(o => (o === section.label ? null : section.label))}
                >
                  {section.label}<span className="fc-caret">▼</span>
                </button>
                {open && (
                  <div className="fc-drop">
                    {section.items.map(([label, href]) => (
                      <a
                        key={`${section.label}-${href}`}
                        href={href}
                        className={href === pathname ? 'active' : ''}
                        onClick={closeAll}
                      >
                        {label}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>

      </nav>

      {/* Mobile */}
      {menuOpen && <div className="fc-backdrop" onClick={closeAll} />}
      {menuOpen && <div className="fc-sheet">
          {SECTIONS.map(section => {
            if (!section.items) {
              return (
                <div key={section.href} style={section.href === '/export' ? { display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `1px solid ${border}` } : undefined}>
                  <a
                    href={section.href}
                    className={pathname === section.href ? 'active' : ''}
                    onClick={closeAll}
                    style={section.href === '/export' ? { flex: 1, border: 0 } : undefined}
                  >
                    {section.label}
                  </a>
                  {section.href === '/export' && (
                    <span style={{ paddingRight: 16 }}>
                      <SyncEspnButton muted={muted} border={border} />
                    </span>
                  )}
                </div>
              )
            }
            const open = openGroup === section.label
            return (
              <div key={section.label}>
                <button
                  className={`fc-sheet-group${sectionHasPath(section, pathname) ? ' has-active' : ''}`}
                  aria-expanded={open}
                  onClick={() => setOpenGroup(g => (g === section.label ? null : section.label))}
                >
                  {section.label}<span className="fc-caret">{open ? '▲' : '▼'}</span>
                </button>
                {open && (
                  <div className="fc-sheet-sub">
                    {section.items.map(([label, href]) => (
                      <a
                        key={`${section.label}-${href}`}
                        href={href}
                        className={href === pathname ? 'active' : ''}
                        onClick={closeAll}
                      >
                        {label}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
      </div>}

      <button
        className="fc-fab"
        onClick={() => setMenuOpen(o => !o)}
        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={menuOpen}
      >
        {menuOpen ? '✕' : '☰'}
      </button>
    </>
  )
}
