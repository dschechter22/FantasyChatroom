'use client'
// Box score for one past matchup: both lineups slot by slot with every
// player's points (and projection where ESPN had one), then the benches.
// Lineups come from lib/lineupWeekly (2019 on, plus the season in progress).
import { useState, useEffect } from 'react'
import { useLayout } from '../hooks/useLayout'
import { loadLineupWeekly } from '../lib/lineupWeekly'

const SLOTS = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'D/ST', 'K']
const posColor = { QB: '#4285F4', RB: '#34A853', WR: '#FBBC04', TE: '#EA4335', K: '#46BDC6', 'D/ST': '#7BAAF7' }

// The lineup game for one manager that week. A two-week playoff game
// (2019-20) shows both weeks when the score given is its two-week total.
function findWeeks(lw, year, week, mgr, score) {
  const g = lw?.games.find(x => x.year === year && x.mgr === mgr && x.weeks.some(w => w.week === week))
  if (!g) return null
  if (g.weeks.length > 1 && score != null && Math.abs(score - g.total) < 0.5) return g.weeks
  return g.weeks.filter(w => w.week === week)
}

export default function GameScoreboard({ year, week, label, away, home, onClose }) {
  const { d, effectiveMobile, bg, text, muted, border, rowAlt, gold } = useLayout()
  const [lw, setLw] = useState(undefined)
  useEffect(() => { loadLineupWeekly().then(x => setLw(x || null)) }, [])
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const aWeeks = lw ? findWeeks(lw, year, week, away.name, away.score) : null
  const hWeeks = lw ? findWeeks(lw, year, week, home.name, home.score) : null
  const awayWon = away.score > home.score, homeWon = home.score > away.score
  const num = { fontVariantNumeric: 'tabular-nums' }

  const cell = (p, align, better) => p ? (
    <div style={{ textAlign: align, minWidth: 0 }}>
      <div style={{ fontSize: effectiveMobile ? 12 : 13, fontWeight: 600, color: text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
      <div style={{ fontSize: 10, color: muted }}>{p.pos} · {p.nfl}{p.proj ? ` · proj ${p.proj.toFixed(1)}` : ''}</div>
    </div>
  ) : <div style={{ fontSize: 11, color: muted, textAlign: align }}>—</div>
  const pts = (p, better) => (
    <span style={{ ...num, fontSize: effectiveMobile ? 13 : 15, fontWeight: better ? 700 : 500, color: p ? (better ? text : muted) : muted, minWidth: 44, textAlign: 'center' }}>
      {p ? p.pts.toFixed(1) : ''}
    </span>
  )
  const row = (key, slot, a, h, i) => {
    const ab = a && (!h || a.pts > h.pts), hb = h && (!a || h.pts > a.pts)
    return (
      <div key={key} style={{
        display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 48px 44px 48px minmax(0, 1fr)', alignItems: 'center', gap: 6,
        padding: '7px 8px', background: i % 2 ? 'transparent' : rowAlt, borderLeft: `3px solid ${ab ? gold : 'transparent'}`, borderRight: `3px solid ${hb ? gold : 'transparent'}`,
      }}>
        {cell(a, 'left')}
        {pts(a, ab)}
        <span style={{ fontSize: 10, fontWeight: 700, textAlign: 'center', color: posColor[slot] || muted, letterSpacing: '0.05em' }}>{slot === 'Bench' ? 'BN' : slot}</span>
        {pts(h, hb)}
        {cell(h, 'right')}
      </div>
    )
  }
  // starters lined up slot by slot, then the benches side by side by points
  const board = (aw, hw) => {
    const a = aw?.players || [], h = hw?.players || []
    const rows = []
    SLOTS.forEach(slot => {
      const as = a.filter(p => p.start && p.slot === slot), hs = h.filter(p => p.start && p.slot === slot)
      for (let k = 0; k < Math.max(as.length, hs.length); k++) rows.push([slot, as[k], hs[k]])
    })
    const bench = side => side.filter(p => !p.start).sort((x, y) => y.pts - x.pts)
    const ab = bench(a), hb = bench(h)
    const benchRows = Array.from({ length: Math.max(ab.length, hb.length) }, (_, k) => ['Bench', ab[k], hb[k]])
    const sum = (side, start) => side.filter(p => p.start === start && p.slot !== 'IR').reduce((s, p) => s + p.pts, 0)
    return (
      <>
        {rows.map(([slot, x, y], i) => row(`s${i}`, slot, x, y, i))}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', padding: '10px 8px', borderTop: `1px solid ${border}`, fontSize: 12, fontWeight: 700 }}>
          <span style={num}>{aw ? (aw.score ?? sum(a, true)).toFixed(2) : '—'}</span>
          <span style={{ fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: muted, fontWeight: 500 }}>Starters</span>
          <span style={{ ...num, textAlign: 'right' }}>{hw ? (hw.score ?? sum(h, true)).toFixed(2) : '—'}</span>
        </div>
        {benchRows.length > 0 && <>
          <p style={{ fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, margin: '14px 0 6px', textAlign: 'center' }}>
            Bench · {sum(a, false).toFixed(1)} – {sum(h, false).toFixed(1)}
          </p>
          {benchRows.map(([slot, x, y], i) => row(`b${i}`, x?.slot === 'IR' || y?.slot === 'IR' ? 'Bench' : slot, x, y, i))}
        </>}
      </>
    )
  }

  const nWeeks = Math.max(aWeeks?.length || 0, hWeeks?.length || 0)
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)', zIndex: 1000 }}>
      <aside onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" style={{
        position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
        width: effectiveMobile ? '96vw' : 'min(760px, 94vw)', maxHeight: '88vh', overflowY: 'auto',
        background: bg, color: text, border: `1px solid ${border}`, padding: effectiveMobile ? '14px 12px 22px' : '22px 26px 30px',
        boxShadow: '0 12px 40px rgba(0,0,0,0.3)', fontFamily: "'Inter', sans-serif",
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <span style={{ fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', color: muted }}>{year} · {label}</span>
          <button onClick={onClose} style={{ background: 'transparent', border: `1px solid ${border}`, color: muted, padding: '5px 10px', fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', cursor: 'pointer' }}>Close ✕</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 12, marginBottom: 18 }}>
          <div>
            <div style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? 18 : 22, color: awayWon || !homeWon ? text : muted }}>{away.name}</div>
            {away.team && <div style={{ fontSize: 11, color: muted }}>{away.team}</div>}
          </div>
          <div style={{ ...num, fontSize: effectiveMobile ? 20 : 26, fontWeight: 700, whiteSpace: 'nowrap' }}>
            <span style={{ color: awayWon ? gold : muted }}>{Number(away.score).toFixed(2)}</span>
            <span style={{ color: muted, fontWeight: 400, margin: '0 8px' }}>–</span>
            <span style={{ color: homeWon ? gold : muted }}>{Number(home.score).toFixed(2)}</span>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? 18 : 22, color: homeWon || !awayWon ? text : muted }}>{home.name}</div>
            {home.team && <div style={{ fontSize: 11, color: muted }}>{home.team}</div>}
          </div>
        </div>
        {lw === undefined ? <p style={{ fontSize: 12, color: muted }}>Loading lineups…</p>
          : !nWeeks ? <p style={{ fontSize: 12, color: muted }}>{year < 2019 ? 'Player lineups start in 2019; earlier seasons only have final scores.' : 'No lineup found for this game.'}</p>
          : Array.from({ length: nWeeks }, (_, k) => (
            <div key={k} style={{ marginBottom: 18 }}>
              {nWeeks > 1 && <p style={{ fontSize: 11, letterSpacing: '0.18em', textTransform: 'uppercase', color: muted, margin: '6px 0 8px' }}>Week {(aWeeks?.[k] || hWeeks?.[k]).week}</p>}
              {board(aWeeks?.[k], hWeeks?.[k])}
            </div>
          ))}
      </aside>
    </div>
  )
}
