'use client'
import { useMemo, useRef, useState } from 'react'
import { matchesFilters, inYears } from './PlayerFilters'
import { useDrill } from './DrillDown'

const ordinal = n => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

// player -> one stop per season (end-of-season roster), D/ST left out
export function playerPaths(entries, teams) {
  const teamById = Object.fromEntries(teams.map(t => [t.id, t]))
  const m = new Map()
  entries.forEach(e => {
    const p = e.player, t = teamById[e.team_id]
    if (!p?.name || !t?.season?.year || p.position === 'D/ST') return
    // key by name + position: the players table has a few duplicate rows for one person
    const pid = `${p.name}|${p.position}`
    if (!m.has(pid)) m.set(pid, { pid, name: p.name, pos: p.position, stops: {} })
    m.get(pid).stops[t.season.year] = {
      year: t.season.year, slug: t.manager?.slug, mgr: t.manager?.name || '?',
      fin: t.final_standing, res: t.playoff_result, w: t.wins, l: t.losses,
    }
  })
  return [...m.values()].map(p => ({ ...p, stops: Object.values(p.stops).sort((a, b) => a.year - b.year) }))
}

export const PATH_SORTS = [
  ['franchise', 'Longest with one manager'],
  ['journeymen', 'Most managers'],
  ['seasons', 'Most seasons rostered'],
  ['name', 'Name'],
]

export default function PlayerPaths({ paths, years, f, sort, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const [showN, setShowN] = useState(15)
  const [tip, setTip] = useState(null)
  const box = useRef(null)

  const rows = useMemo(() => {
    const out = []
    paths.forEach(p => {
      if (!matchesFilters(f, { player: p.name })) return
      const stops = p.stops.filter(s => inYears(f, s.year))
      if (!stops.length) return
      if (f.mgr !== 'all' && !stops.some(s => s.slug === f.mgr)) return
      const count = {}
      stops.forEach(s => { count[s.slug] = (count[s.slug] || 0) + 1 })
      const [topSlug, topN] = f.mgr !== 'all'
        ? [f.mgr, count[f.mgr]]
        : Object.entries(count).sort((a, b) => b[1] - a[1])[0]
      out.push({
        ...p, stops, tenure: topN, tenureMgr: stops.find(s => s.slug === topSlug)?.mgr,
        nMgr: Object.keys(count).length,
      })
    })
    const by = {
      franchise: (a, b) => b.tenure - a.tenure || b.stops.length - a.stops.length || a.name.localeCompare(b.name),
      journeymen: (a, b) => b.nMgr - a.nMgr || b.stops.length - a.stops.length || a.name.localeCompare(b.name),
      seasons: (a, b) => b.stops.length - a.stops.length || b.tenure - a.tenure || a.name.localeCompare(b.name),
      name: (a, b) => a.name.localeCompare(b.name),
    }
    return out.sort(by[sort] || by.franchise)
  }, [paths, f.q, f.mgr, f.from, f.to, sort])

  const cols = years.filter(y => inYears(f, y))
  const LW = effectiveMobile ? 128 : 170, cw = effectiveMobile ? 24 : 44, rh = 30
  const shown = rows.slice(0, showN)
  const W = LW + cols.length * cw + 8, H = 22 + shown.length * rh
  const lineMuted = d ? 'rgba(255,255,255,0.22)' : 'rgba(13,33,82,0.2)'
  const surface = d ? 'var(--fc-card)' : 'var(--fc-card)'
  const chip = {
    padding: '5px 10px', fontSize: '11px', cursor: 'pointer', fontFamily: "'Inter', sans-serif",
    background: 'none', border: `1px solid ${border}`, color: text, letterSpacing: '0.08em', textTransform: 'uppercase',
  }
  const sub = p => sort === 'journeymen' ? `${p.nMgr} manager${p.nMgr === 1 ? '' : 's'}`
    : sort === 'seasons' ? `${p.stops.length} season${p.stops.length === 1 ? '' : 's'}`
    : `${p.tenure} yr${p.tenure === 1 ? '' : 's'} with ${p.tenureMgr}`

  const show = (e, lines) => {
    const r = box.current.getBoundingClientRect()
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, lines })
  }

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, margin: '0 0 8px' }}>
        {rows.length} player{rows.length === 1 ? '' : 's'}{f.active ? ' match the filters' : ''}
      </p>
      {shown.length > 0 && (
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: W * 1.4, display: 'block' }} onMouseLeave={() => setTip(null)}>
          {cols.map((y, i) => (
            <text key={y} x={LW + i * cw + cw / 2} y={11} textAnchor="middle" fontSize={effectiveMobile ? 8 : 10} fill={muted}>&apos;{String(y).slice(2)}</text>
          ))}
          {shown.map((p, r) => {
            const y = 26 + r * rh + 8
            const pts = p.stops.map(s => ({ ...s, x: LW + cols.indexOf(s.year) * cw + cw / 2 }))
            return (
              <g key={p.pid}>
                <text x={LW - 10} y={y + 1} textAnchor="end" fontSize={effectiveMobile ? 12 : 12} fill={text} style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => drill.open({ type: 'player', name: p.name, pos: p.pos })}>{p.name}</text>
                <text x={LW - 10} y={y + 12} textAnchor="end" fontSize={effectiveMobile ? 9 : 9} fill={muted}>{p.pos} · {sub(p)}</text>
                {pts.slice(1).map((s, i) => {
                  const a = pts[i]
                  if (s.year - a.year !== 1) return null
                  const same = s.slug === a.slug
                  return <line key={s.year} x1={a.x} x2={s.x} y1={y} y2={y} stroke={same ? colorOf(s.slug) : lineMuted} strokeOpacity={same ? 0.75 : 1} strokeWidth={same ? 4 : 1.5} />
                })}
                {pts.map(s => (
                  <circle key={s.year} cx={s.x} cy={y} r={effectiveMobile ? 6 : 7.5} fill={colorOf(s.slug)} stroke={surface} strokeWidth={2}
                    opacity={f.mgr !== 'all' && s.slug !== f.mgr ? 0.35 : 1}
                    style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'player', name: p.name, pos: p.pos })}
                    onMouseMove={e => show(e, [`${p.name} · ${s.year}`, `on ${s.mgr}'s roster`, `team: ${s.w}-${s.l}${s.fin ? `, finished ${ordinal(s.fin)}` : ' (in progress)'}${s.res ? ` · ${s.res}` : ''}`])} />
                ))}
              </g>
            )
          })}
        </svg>
      )}
      {!rows.length && <p style={{ fontSize: '12px', color: muted }}>No players match these filters.</p>}
      {rows.length > showN && (
        <button onClick={() => setShowN(n => n + 15)} style={{ ...chip, marginTop: '10px' }}>Show more ({rows.length - showN} left)</button>
      )}
      {tip && (
        <div style={{
          position: 'absolute', left: Math.min(tip.x + 14, (box.current?.clientWidth || 600) - 230), top: tip.y + 14, pointerEvents: 'none',
          background: d ? '#2b3242' : '#fff', border: `1px solid ${border}`, padding: '8px 10px', fontSize: '12px', color: text, lineHeight: 1.45, width: 220, zIndex: 5,
        }}>
          {tip.lines.map((l, i) => <div key={i} style={{ fontWeight: i === 0 ? 600 : 400 }}>{l}</div>)}
        </div>
      )}
      <p style={{ fontSize: '11px', color: muted, marginTop: '12px', lineHeight: 1.5 }}>
        One dot per season the player finished on a league roster, in that manager&apos;s color; a thick line means the same manager kept them the next year.
        Past seasons use end-of-season rosters, so a player dropped or traded mid-year shows only where they finished. D/ST left out.
        {f.mgr !== 'all' ? ' With a manager picked, the list shows players who were ever on that manager’s roster, and tenure counts seasons with that manager.' : ''}
      </p>
    </div>
  )
}
