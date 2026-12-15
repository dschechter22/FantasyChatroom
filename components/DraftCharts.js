'use client'
import { useMemo, useRef, useState } from 'react'
import { matchesFilters } from './PlayerFilters'
import { useDrill } from './DrillDown'

// Draft picks use their own manager labels (e.g. "JM" for "JM/Cameron").
// Map them onto the league's manager slugs and display names.
export function draftManagerMap(allManagers) {
  return name => {
    if (!name) return null
    const hit = allManagers.find(([, n]) => n === name) || allManagers.find(([, n]) => n.split('/')[0] === name.split('/')[0])
    return hit ? { slug: hit[0], name: hit[1] } : { slug: name, name }
  }
}

// Oakland moved to Las Vegas; count them as one franchise.
const nflKey = t => {
  const u = String(t || '').toUpperCase()
  return u === 'OAK' ? 'LV' : u
}

function useTip() {
  const [tip, setTip] = useState(null)
  const box = useRef(null)
  const show = (e, lines) => {
    const r = box.current.getBoundingClientRect()
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, lines })
  }
  return { tip, box, show, hide: () => setTip(null) }
}
function Tip({ tip, box, d, border, text }) {
  if (!tip) return null
  const w = 250
  return (
    <div style={{
      position: 'absolute', left: Math.max(0, Math.min(tip.x + 14, (box.current?.clientWidth || 600) - w)), top: tip.y + 16, pointerEvents: 'none',
      background: d ? '#2b3242' : '#fff', border: `1px solid ${border}`, padding: '8px 10px', fontSize: '12px', color: text, lineHeight: 1.45, width: w, zIndex: 5,
    }}>
      {tip.lines.map((l, i) => <div key={i} style={{ fontWeight: i === 0 ? 600 : 400 }}>{l}</div>)}
    </div>
  )
}

const mix = (a, b, t) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(',')})`

// ---- Manager x NFL team grid
export function NflTeamGrid({ picks, f, mgrOf, managers, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [mode, setMode] = useState('affinity')
  const { cells, cols, rows, lgShare, mgrTotal } = useMemo(() => {
    const ps = picks.filter(p => p.nfl_team && matchesFilters(f, { player: p.player_name, year: Number(p.season) }))
    const cells = {}, colTot = {}, mgrTotal = {}
    ps.forEach(p => {
      const m = mgrOf(p.manager_name)
      if (!m || (f.mgr !== 'all' && m.slug !== f.mgr)) return
      const t = nflKey(p.nfl_team)
      const k = `${m.slug}|${t}`
      ;(cells[k] ||= []).push(p)
      colTot[t] = (colTot[t] || 0) + 1
      mgrTotal[m.slug] = (mgrTotal[m.slug] || 0) + 1
    })
    const total = Object.values(colTot).reduce((a, b) => a + b, 0)
    const lgShare = Object.fromEntries(Object.entries(colTot).map(([t, n]) => [t, n / total]))
    const cols = Object.keys(colTot).sort((a, b) => (a === 'FA') - (b === 'FA') || a.localeCompare(b))
    const rows = managers.filter(([s]) => mgrTotal[s])
    return { cells, cols, rows, lgShare, mgrTotal }
  }, [picks, f.q, f.mgr, f.from, f.to, mgrOf, managers])

  const cw = 22, LW = 96, T = 18, rh = 22
  const W = LW + cols.length * cw + 4, H = T + rows.length * rh + 4
  const seqLo = d ? [52, 58, 72] : [233, 230, 223], greenHi = d ? [79, 191, 122] : [31, 138, 76]
  const red = d ? [239, 107, 94] : [192, 57, 43], mid = d ? [74, 74, 71] : [221, 218, 211]
  const maxN = Math.max(1, ...Object.values(cells).map(c => c.length))
  const ratio = (slug, t) => {
    const n = cells[`${slug}|${t}`]?.length || 0
    const exp = (mgrTotal[slug] || 0) * (lgShare[t] || 0)
    return { n, exp, r: exp ? n / exp : 0 }
  }
  const color = (slug, t) => {
    const { n, r } = ratio(slug, t)
    if (mode === 'count') return n ? mix(seqLo, greenHi, (n / maxN) ** 0.8) : 'none'
    if (!n) return mix(mid, red, 0.35)
    const l = Math.max(-1, Math.min(1, Math.log2(r) / 1.5))
    return l >= 0 ? mix(mid, greenHi, l ** 0.8) : mix(mid, red, (-l) ** 0.8)
  }
  const favorites = rows.map(([s, name]) => {
    const best = cols.filter(t => t !== 'FA').map(t => ({ t, ...ratio(s, t) })).filter(x => x.n >= 3).sort((a, b) => b.r - a.r || b.n - a.n)[0]
    return best ? { s, name, ...best } : null
  }).filter(Boolean)
  const btn = on => ({
    padding: '5px 10px', fontSize: '11px', cursor: 'pointer', fontFamily: "'Inter', sans-serif",
    border: `1px solid ${border}`, background: on ? text : 'transparent', color: on ? (d ? '#1a1f2b' : '#fff') : muted,
  })
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}>
        <button onClick={() => setMode('affinity')} style={btn(mode === 'affinity')}>vs. league average</button>
        <button onClick={() => setMode('count')} style={btn(mode === 'count')}>Pick count</button>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', minWidth: effectiveMobile ? 720 : 0, display: 'block' }} onMouseLeave={hide}>
          {cols.map((t, i) => (
            <text key={t} x={LW + i * cw + cw / 2} y={T - 5} textAnchor="middle" fontSize={8} letterSpacing="-0.2" fill={muted}>{t}</text>
          ))}
          {rows.map(([s, name], ri) => {
            const y = T + ri * rh
            return (
              <g key={s}>
                <text x={LW - 8} y={y + 14} textAnchor="end" fontSize={11} fill={text}>{name}</text>
                {cols.map((t, ci) => {
                  const list = cells[`${s}|${t}`] || []
                  const { n, exp, r } = ratio(s, t)
                  return (
                    <g key={t} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'nfl', slug: s, team: t })} onMouseMove={e => show(e, [`${name} · ${t}`, `${n} pick${n === 1 ? '' : 's'} (league-average manager: ${exp.toFixed(1)})${n ? ` · ${r.toFixed(1)}x` : ''}`,
                      ...list.sort((a, b) => b.season - a.season).slice(0, 10).map(p => `${p.season} R${p.round}: ${p.player_name} (${p.position})`), ...(list.length > 10 ? ['…'] : [])])}>
                      <rect x={LW + ci * cw + 1} y={y + 1} width={cw - 2} height={rh - 2} rx={2} fill={color(s, t)} stroke={mode === 'count' && !n ? border : 'none'} strokeOpacity={0.5} />
                      {n > 0 && cw >= 20 && <text x={LW + ci * cw + cw / 2} y={y + 14} textAnchor="middle" fontSize={9} fill={(mode === 'count' ? n / maxN > 0.55 : Math.abs(Math.log2(r || 1)) > 0.9) ? '#fff' : text}>{n}</text>}
                    </g>
                  )
                })}
              </g>
            )
          })}
        </svg>
      </div>
      {mode === 'affinity' && (
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', fontSize: '11px', color: muted, marginTop: '10px', flexWrap: 'wrap' }}>
          <span>fewer than expected</span>
          <span style={{ width: 140, height: 8, background: `linear-gradient(90deg, ${mix(mid, red, 1)}, ${mix(mid, red, 0)}, ${mix(mid, greenHi, 1)})` }} />
          <span>more than expected</span>
        </div>
      )}
      {favorites.length > 0 && (
        <p style={{ fontSize: '12px', color: text, marginTop: '14px', lineHeight: 1.8 }}>
          <span style={{ fontSize: '10px', letterSpacing: '0.18em', textTransform: 'uppercase', color: muted, marginRight: 6 }}>Favorite team</span>
          {favorites.map(fv => (
            <span key={fv.s} style={{ marginRight: 14, whiteSpace: 'nowrap' }}>
              <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: colorOf(fv.s), marginRight: 5 }} />
              {fv.name}: {fv.t} <span style={{ color: muted }}>({fv.n} picks, {fv.r.toFixed(1)}x)</span>
            </span>
          ))}
        </p>
      )}
      <p style={{ fontSize: '11px', color: muted, marginTop: '8px', lineHeight: 1.5 }}>
        Every draft pick, by the player&apos;s NFL team at draft time. &quot;vs. league average&quot; compares a manager&apos;s picks from a team with what a manager would take from that team at the league&apos;s overall rate, so popular teams (like KC) don&apos;t look like everyone&apos;s favorite. Favorite = highest ratio with at least 3 picks. Oakland counts as Las Vegas; FA = unsigned at draft time.
      </p>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

export const CRUSH_SORTS = [
  ['times', 'Times drafted'],
  ['capital', 'Earliest average round'],
  ['recent', 'Most recent'],
  ['name', 'Player name'],
]

// ---- Draft crushes: players one manager drafted in more than one season
export function DraftCrushes({ picks, f, sort, mgrOf, years, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [showN, setShowN] = useState(15)
  const rows = useMemo(() => {
    const m = new Map()
    picks.forEach(p => {
      const mg = mgrOf(p.manager_name)
      if (!mg || !p.player_name) return
      const k = `${mg.slug}|${p.player_name}`
      if (!m.has(k)) m.set(k, { key: k, player: p.player_name, pos: p.position, slug: mg.slug, mgr: mg.name, picks: [] })
      m.get(k).picks.push(p)
    })
    const out = []
    m.forEach(r => {
      const ps = r.picks.filter(p => matchesFilters(f, { player: r.player, manager: r.slug, year: Number(p.season) }))
      const seasons = new Set(ps.map(p => p.season))
      if (seasons.size < 2) return
      ps.sort((a, b) => a.season - b.season)
      out.push({ ...r, picks: ps, times: seasons.size, avgRound: ps.reduce((a, p) => a + p.round, 0) / ps.length, last: ps[ps.length - 1].season })
    })
    const by = {
      times: (a, b) => b.times - a.times || a.avgRound - b.avgRound,
      capital: (a, b) => a.avgRound - b.avgRound || b.times - a.times,
      recent: (a, b) => b.last - a.last || b.times - a.times,
      name: (a, b) => a.player.localeCompare(b.player),
    }
    return out.sort(by[sort] || by.times)
  }, [picks, f.q, f.mgr, f.from, f.to, sort, mgrOf])
  const cols = years.filter(y => (f.from === 'all' || y >= Number(f.from)) && (f.to === 'all' || y <= Number(f.to)))
  const shown = rows.slice(0, showN)
  const LW = effectiveMobile ? 128 : 190, cw = effectiveMobile ? 26 : 44, rh = 30
  const W = LW + cols.length * cw + 8, H = 22 + shown.length * rh
  const surface = d ? 'var(--fc-card)' : 'var(--fc-card)'
  const chip = {
    padding: '5px 10px', fontSize: '11px', cursor: 'pointer', fontFamily: "'Inter', sans-serif",
    background: 'none', border: `1px solid ${border}`, color: text, letterSpacing: '0.08em', textTransform: 'uppercase',
  }
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, margin: '0 0 8px' }}>
        {rows.length} manager-player pair{rows.length === 1 ? '' : 's'} drafted in 2+ seasons{f.active ? ' (filtered)' : ''}
      </p>
      {shown.length > 0 && (
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: W * 1.4, display: 'block' }} onMouseLeave={hide}>
          {cols.map((y, i) => <text key={y} x={LW + i * cw + cw / 2} y={11} textAnchor="middle" fontSize={effectiveMobile ? 8 : 10} fill={muted}>&apos;{String(y).slice(2)}</text>)}
          {shown.map((r, ri) => {
            const y = 26 + ri * rh + 6
            const pts = r.picks.map(p => ({ ...p, x: LW + cols.indexOf(Number(p.season)) * cw + cw / 2 })).filter(p => p.x >= LW)
            return (
              <g key={r.key}>
                <text x={LW - 10} y={y + 1} textAnchor="end" fontSize={12} fill={text} style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => drill.open({ type: 'player', name: r.player, pos: r.pos })}>{r.player}</text>
                <text x={LW - 10} y={y + 12} textAnchor="end" fontSize={9} fill={muted}>{r.pos} · {r.mgr} · {r.times}x, avg rd {r.avgRound.toFixed(1)}</text>
                {pts.length > 1 && <line x1={pts[0].x} x2={pts[pts.length - 1].x} y1={y} y2={y} stroke={colorOf(r.slug)} strokeOpacity={0.3} strokeWidth={2} />}
                {pts.map(p => {
                  const rad = Math.max(8.5, 12.5 - p.round * 0.3) * (effectiveMobile ? 0.85 : 1)
                  return (
                    <g key={`${p.season}-${p.round}`} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'player', name: r.player, pos: r.pos })} onMouseMove={e => show(e, [`${r.player} · ${p.season}`, `${r.mgr}, round ${p.round} (pick ${p.overall_pick ?? '—'})`])}>
                      <circle cx={p.x} cy={y} r={rad} fill={colorOf(r.slug)} stroke={surface} strokeWidth={1.5} />
                      <text x={p.x} y={y + 3.5} textAnchor="middle" fontSize={effectiveMobile ? 8 : 9.5} fill="#fff" fontWeight={600}>{p.round}</text>
                    </g>
                  )
                })}
              </g>
            )
          })}
        </svg>
      )}
      {!rows.length && <p style={{ fontSize: '12px', color: muted }}>No repeat picks match these filters.</p>}
      {rows.length > showN && <button onClick={() => setShowN(n => n + 15)} style={{ ...chip, marginTop: '10px' }}>Show more ({rows.length - showN} left)</button>}
      <p style={{ fontSize: '11px', color: muted, marginTop: '12px' }}>The number in each dot is the round; bigger dots are earlier picks. Hover a dot for the pick.</p>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}
