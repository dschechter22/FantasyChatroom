'use client'
// All-time power score charts for the Graphs page: every team-season on the
// league's all-time scale (lib/powerScore.js), three ways. Hover (or tap) a dot
// for that team's inputs.
import { useState } from 'react'
import { buildPowerIndex } from '../lib/powerScore'
import { bracketOutcomes } from '../lib/playoffs'
import { useDrill } from './DrillDown'

// One row per team-season with everything the charts and tooltip show.
// `live`: liveOutcomes() for the season in progress, so it can be filtered by
// how far each team has gotten so far.
// `poGames`: playoff games (any kind). Finished seasons' outcomes are read from
// them (lib/playoffs bracketOutcomes); seasons without any fall back to the
// stored playoff_result / made_playoffs / final_standing.
export function powerRows(teams, matchups, live = {}, poGames = []) {
  const { details } = buildPowerIndex(matchups, teams)
  const byId = Object.fromEntries(teams.map(t => [t.id, t]))
  const years = teams.map(t => t.season?.year).filter(Boolean)
  const currentYear = years.length ? Math.max(...years) : null
  const champOf = {}
  teams.forEach(t => { if (t.playoff_result === 'Champion' && t.season?.year) champOf[t.season.year] = t.id })
  const bracket = bracketOutcomes(poGames, champOf)
  const traced = new Set(poGames.filter(m => !m.is_consolation && !m.is_mol_bowl).map(m => m.season?.year))
  return Object.entries(details).map(([id, x]) => {
    const t = byId[id]
    if (!t?.season?.year) return null
    const inProgress = t.season.year === currentYear && t.final_standing == null
    const b = !inProgress && traced.has(t.season.year) ? bracket[id] || { made: false, semis: false, finals: false, champ: false, mol: false } : null
    return {
      po: b,
      id, name: t.manager?.name || t.team_name || '?', slug: t.manager?.slug, year: t.season.year,
      w: t.wins, l: t.losses, result: t.playoff_result || (inProgress ? 'In progress' : ''),
      inProgress, made: !!t.made_playoffs, place: t.final_standing ?? null, live: inProgress ? live[id] || null : null,
      current: t.season.year === currentYear, champ: t.playoff_result === 'Champion',
      score: x.score, rank: x.rank, of: x.of, games: x.games,
      ppg: x.ppg, lgPpg: x.leaguePpg, ppgVs: x.ppgVsLeague * 100,
      median: x.median, lgMed: x.leagueMedian, medVs: x.medianVsLeague * 100,
      ap: x.allPlay * 100,
    }
  }).filter(Boolean).sort((a, b) => a.rank - b.rank)
}

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const palette = d => ({
  mid: hex(d ? '#4a4a47' : '#cfcfca'),
  hi: hex(d ? '#4fbf7a' : '#1f8a4c'),
  lo: hex(d ? '#ef6b5e' : '#c0392b'),
  champ: d ? '#d28e05' : '#f2a600',
  mark: d ? '#38bdf8' : '#0284c7',
})
// Red below the all-time average (50), gray at it, green above.
const scoreColor = (score, pal) => {
  const t = Math.max(-1, Math.min(1, (score - 50) / 35))
  const end = t >= 0 ? pal.hi : pal.lo
  const a = Math.abs(t) ** 0.8
  return `rgb(${pal.mid.map((m, i) => Math.round(m + (end[i] - m) * a)).join(',')})`
}
const signed = v => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`
const LO = 10, HI = 95

// Beeswarm placement: items [{x}] sorted by x get a vertical offset so no two
// dots sit closer than minD (center to center). Tries 0, -step, +step, -2step...
function spread(items, minD, step, maxK = 40) {
  const placed = []
  return items.map(it => {
    let off = 0
    for (let k = 0; k <= maxK; k++) {
      off = k === 0 ? 0 : (k % 2 ? -1 : 1) * Math.ceil(k / 2) * step
      if (!placed.some(p => Math.hypot(p.x - it.x, p.off - off) < minD)) break
    }
    placed.push({ x: it.x, off })
    return { ...it, off }
  })
}

// Labels along one line: each wants to sit at its own x; push neighbors apart
// so none overlap, keeping them inside [lo, hi]. items sorted by x, with w.
function unclash(items, lo, hi, pad = 6) {
  const out = items.map(it => ({ ...it, lx: it.x }))
  for (let i = 1; i < out.length; i++) {
    const min = out[i - 1].lx + (out[i - 1].w + out[i].w) / 2 + pad
    if (out[i].lx < min) out[i].lx = min
  }
  for (let i = out.length - 1; i >= 0; i--) {
    const max = i === out.length - 1 ? hi - out[i].w / 2 : out[i + 1].lx - (out[i].w + out[i + 1].w) / 2 - pad
    if (out[i].lx > max) out[i].lx = max
  }
  if (out.length && out[0].lx < lo + out[0].w / 2) out[0].lx = lo + out[0].w / 2
  return out
}

// Season outcome filter. The season in progress matches once that outcome is
// settled (seeds after the regular season, then bracket results as they come).
const DEEP = ['Champion', 'Runner Up', 'Third Place']
export const OUTCOMES = [
  ['all', 'All seasons', null, null],
  ['playoffs', 'Made playoffs', r => r.made || DEEP.includes(r.result), 'made'],
  ['missed', 'Missed playoffs', r => !r.made && !DEEP.includes(r.result), 'missed'],
  ['semis', 'Semifinals', r => DEEP.includes(r.result) || (r.made && r.place != null && r.place <= 4), 'semis'],
  ['finals', 'Finals', r => r.result === 'Champion' || r.result === 'Runner Up', 'finals'],
  ['champ', 'Champion', r => r.result === 'Champion', 'champ'],
  ['mol', 'Mol Bowl', r => /mol bowl|sacko/i.test(r.result || ''), 'mol'],
].map(([key, label, test, liveKey]) => [key, label, test && (r => (
  r.inProgress ? !!r.live?.[liveKey]
    // finished season with playoff games: what the bracket shows (Mol Bowl also by its stored label)
    : r.po ? !!r.po[liveKey] || (key === 'missed' && !r.po.made) || (key === 'mol' && test(r))
    : test(r)))])

export function PowerLegend({ d, muted, text, current, managers, marked }) {
  const pal = palette(d)
  const g = (a, b) => `linear-gradient(90deg, ${a}, ${b})`
  const c = arr => `rgb(${arr.join(',')})`
  const ring = color => ({ width: 10, height: 10, borderRadius: '50%', display: 'inline-block', background: c(pal.mid), boxShadow: `0 0 0 2.5px ${color}` })
  return (
    <div style={{ display: 'flex', gap: '18px', flexWrap: 'wrap', alignItems: 'center', fontSize: '11px', color: muted, marginBottom: '10px' }}>
      {managers ? managers.map(([name, color]) => (
        <span key={name} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <i style={{ width: 10, height: 10, borderRadius: '50%', display: 'inline-block', background: color }} />{name}
        </span>
      )) : <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
        Score 15 <i style={{ width: 60, height: 8, borderRadius: 4, display: 'inline-block', background: g(c(pal.lo), c(pal.mid)) }} /> 50
        <i style={{ width: 60, height: 8, borderRadius: 4, display: 'inline-block', background: g(c(pal.mid), c(pal.hi)) }} /> 85
      </span>}
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}><i style={ring(pal.champ)} />Champion</span>
      {current && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}><i style={ring(text)} />{current} team</span>}
      {marked > 0 && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}><i style={{ ...ring(pal.mark), boxShadow: `0 0 0 2px ${c(pal.mid)}, 0 0 0 4.5px ${pal.mark}` }} />Highlighted</span>}
    </div>
  )
}

export default function PowerScoreChart({ variant, rows, selected, outcome, marked, colorOf, d, effectiveMobile, text, muted, gridColor, surface }) {
  const drill = useDrill()
  const [hover, setHover] = useState(null)
  if (!rows?.length) return <p style={{ color: muted, fontSize: '12px' }}>Loading…</p>
  const pal = palette(d)
  // Manager filter: teams outside it stay as faded dots without hover or labels,
  // so a selected team's all-time placement keeps its context.
  const pick = selected ? new Set(selected) : null
  // highlighted team-seasons: always shown, ringed and named
  const marks = new Set(marked || [])
  const isOn = r => marks.has(r.id) || ((!pick || pick.has(r.slug)) && (!outcome || outcome(r)))
  // Filtered to some managers: their dots take the manager's own color (the
  // filter button's) and everyone else fades to gray. All managers: score colors.
  const filtered = !!pick && rows.some(r => !pick.has(r.slug))
  const fillOf = r => (filtered && colorOf ? colorOf(r.slug) : scoreColor(r.score, pal))
  const W = effectiveMobile ? 420 : 940
  const fs = effectiveMobile ? 12 : 11
  const rad = effectiveMobile ? 5 : 6
  const ringOf = r => (r.champ ? pal.champ : r.current ? text : surface)
  // champions and the current season draw last, on top
  const rank = r => (isOn(r) ? 2 : 0) + (r.champ || r.current ? 1 : 0) + (marks.has(r.id) ? 4 : 0)
  const markedRows = rows.filter(r => marks.has(r.id))
  const labelW = str => str.length * fs * 0.6 + 4
  const layered = [...rows].sort((a, b) => rank(a) - rank(b))
  const label = (x, y, s, anchor = 'middle', key) => (
    <text key={key || `${s}-${x}-${y}`} x={x} y={y} textAnchor={anchor} fill={text} fontSize={fs} fontWeight="600"
      stroke={surface} strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">{s}</text>
  )
  // a plain function, not a component, so dots aren't remounted on every hover
  const dot = (r, x, y) => {
    const big = r.champ || r.current
    const on = hover?.r.id === r.id
    const show = e => setHover({ r, x: e.clientX, y: e.clientY })
    if (!isOn(r)) return <circle key={r.id} cx={x} cy={y} r={rad - 1} fill={filtered ? `rgb(${pal.mid.join(',')})` : scoreColor(r.score, pal)} opacity={filtered ? 0.45 : 0.18} />
    return (
      <g key={r.id}>
        {marks.has(r.id) && <circle cx={x} cy={y} r={rad + 6} fill="none" stroke={pal.mark} strokeWidth={3} />}
        <circle cx={x} cy={y} r={(big ? rad + 1 : rad) + (on ? 3 : 0)} fill={fillOf(r)} stroke={ringOf(r)} strokeWidth={big ? 2.5 : 2} />
        <circle cx={x} cy={y} r={rad + 6} fill="transparent" style={{ cursor: 'pointer' }}
          onMouseEnter={show} onMouseMove={show} onClick={() => drill.open({ type: 'team', id: r.id })} onMouseLeave={() => setHover(null)} />
      </g>
    )
  }
  const xScale = (lo, hi, a, b) => v => a + (v - lo) / (hi - lo) * (b - a)
  const scoreAxis = (X, y0, y1, avgY) => (
    <g>
      {[20, 30, 40, 50, 60, 70, 80, 90].map(v => (
        <g key={v}>
          <line x1={X(v)} x2={X(v)} y1={y0} y2={y1} stroke={gridColor} strokeWidth={v === 50 ? 1.5 : 1} strokeDasharray={v === 50 ? '4 3' : undefined} />
          <text x={X(v)} y={y1 + 16} textAnchor="middle" fill={muted} fontSize={fs}>{v}</text>
        </g>
      ))}
      <text x={X(50) + (avgY ? 4 : 0)} y={avgY || y0 - 6} textAnchor={avgY ? 'start' : 'middle'} fill={muted} fontSize={fs}>average (50)</text>
    </g>
  )

  let svg = null
  if (variant === 'season') {
    const years = [...new Set(rows.map(r => r.year))].sort((a, b) => b - a)
    const RH = effectiveMobile ? 40 : 46, T = 24, L = 50, R = W - 16
    const H = T + years.length * RH + 28
    const X = xScale(LO, HI, L, R)
    const yOf = yr => T + years.indexOf(yr) * RH + RH / 2
    // teams with near-identical scores in one season step up/down off the line
    const offOf = {}
    years.forEach(yr => {
      const list = rows.filter(r => r.year === yr).map(r => ({ id: r.id, x: X(r.score) })).sort((a, b) => a.x - b.x)
      spread(list, 2 * rad + 4, 2 * rad + 4, 4).forEach(p => { offOf[p.id] = Math.max(-(RH / 2 - rad), Math.min(RH / 2 - rad, p.off)) })
    })
    const dy = r => yOf(r.year) + (offOf[r.id] || 0)
    svg = (
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}>
        {scoreAxis(X, T, T + years.length * RH)}
        {years.map(yr => (
          <g key={yr}>
            <text x={L - 12} y={yOf(yr) + 4} textAnchor="end" fill={muted} fontSize={fs}>{yr}</text>
            <line x1={L} x2={R} y1={yOf(yr)} y2={yOf(yr)} stroke={gridColor} />
          </g>
        ))}
        {layered.map(r => dot(r, X(r.score), dy(r)))}
        {years.flatMap(yr => unclash(markedRows.filter(r => r.year === yr).map(r => ({ r, x: X(r.score), w: labelW(r.name) })).sort((a, b) => a.x - b.x), L, R)
          .map(p => label(p.lx, dy(p.r) - rad - 9, p.r.name, 'middle', `m${p.r.id}`)))}
      </svg>
    )
  } else if (variant === 'swarm') {
    const L = 20, R = W - 20, X = xScale(LO, HI, L, R)
    // room for the ringed (bigger) dots plus a sliver of gap, so none overlap
    const minD = 2 * (rad + 2) + 1
    const pts = spread([...rows].sort((a, b) => a.score - b.score).map(r => ({ r, x: X(r.score) })), minD, minD * 0.55)
    const ext = Math.max(...pts.map(p => Math.abs(p.off))) + rad + 14
    // highlighted past teams get name lanes below the swarm, like 2026's above
    const below = pts.filter(p => marks.has(p.r.id) && !p.r.current).sort((a, b) => a.x - b.x)
      .map((p, i) => ({ ...p, w: labelW(`${p.r.year} ${p.r.name}`), lane: i % 2 }))
    const extra = below.length ? 40 : 0
    const mid = ext + 52, H = mid + ext + 34 + extra
    const bLanes = [mid + ext + 8, mid + ext + 24]
    const under = [0, 1].flatMap(li => unclash(below.filter(p => p.lane === li), L, R).map(p => ({ ...p, ly: bLanes[li] })))
    // current-season names in two label lanes above the swarm; neighbors
    // alternate lanes and slide sideways until none overlap
    const lanes = [18, 34]
    // on a phone there's only room to name the season's best and worst
    const cur = pts.filter(p => p.r.current && isOn(p.r)).sort((a, b) => a.x - b.x)
    const named = (effectiveMobile ? cur.filter((p, i) => i === 0 || i === cur.length - 1) : cur)
      .map((p, i) => ({ ...p, w: p.r.name.length * fs * 0.6 + 4, lane: i % 2 }))
    const now = [0, 1].flatMap(li => unclash(named.filter(p => p.lane === li), L, R).map(p => ({ ...p, ly: lanes[li] })))
    const byId = Object.fromEntries(pts.map(p => [p.r.id, p]))
    svg = (
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}>
        {scoreAxis(X, 46, H - 30 - extra, H - 38 - extra)}
        {under.map(p => <polyline key={`u${p.r.id}`} points={`${p.x},${mid + p.off + 8} ${p.x},${bLanes[0] - 14} ${p.lx},${p.ly - 11}`} fill="none" stroke={pal.mark} strokeOpacity={0.6} />)}
        {now.map(p => <polyline key={`l${p.r.id}`} points={`${p.lx},${p.ly + 4} ${p.x},${lanes[1] + 10} ${p.x},${mid + p.off - 8}`} fill="none" stroke={muted} strokeOpacity={0.5} />)}
        {layered.map(r => { const p = byId[r.id]; return dot(r, p.x, mid + p.off) })}
        {now.map(p => label(p.lx, p.ly, p.r.name, 'middle', `n${p.r.id}`))}
        {under.map(p => label(p.lx, p.ly, `${p.r.year} ${p.r.name}`, 'middle', `u${p.r.id}`))}
      </svg>
    )
  } else {
    const H = effectiveMobile ? 420 : 480, L = 56, R = W - 20, T = 16, B = H - 44
    const xv = rows.map(r => r.ppgVs), yv = rows.map(r => r.ap)
    const x0 = Math.floor(Math.min(...xv) / 5) * 5, x1 = Math.ceil(Math.max(...xv) / 5) * 5
    const y0 = Math.floor(Math.min(...yv) / 10) * 10, y1 = Math.ceil(Math.max(...yv) / 10) * 10
    const X = xScale(x0, x1, L, R), Y = v => B - (v - y0) / (y1 - y0) * (B - T)
    const xt = [], yt = []
    for (let v = x0; v <= x1; v += 5) xt.push(v)
    for (let v = y0; v <= y1; v += 10) yt.push(v)
    svg = (
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}>
        {xt.map(v => (
          <g key={`x${v}`}>
            <line x1={X(v)} x2={X(v)} y1={T} y2={B} stroke={gridColor} strokeDasharray={v === 0 ? '4 3' : undefined} />
            <text x={X(v)} y={B + 16} textAnchor="middle" fill={muted} fontSize={fs}>{v > 0 ? '+' : ''}{v}%</text>
          </g>
        ))}
        {yt.map(v => (
          <g key={`y${v}`}>
            <line x1={L} x2={R} y1={Y(v)} y2={Y(v)} stroke={gridColor} strokeDasharray={v === 50 ? '4 3' : undefined} />
            <text x={L - 8} y={Y(v) + 4} textAnchor="end" fill={muted} fontSize={fs}>{v}%</text>
          </g>
        ))}
        <text x={(L + R) / 2} y={H - 6} textAnchor="middle" fill={muted} fontSize={fs}>PPG vs. league average that season</text>
        <text x={14} y={(T + B) / 2} textAnchor="middle" fill={muted} fontSize={fs} transform={`rotate(-90 14 ${(T + B) / 2})`}>All-play win %</text>
        {layered.map(r => dot(r, X(r.ppgVs), Y(r.ap)))}
        {markedRows.map(r => { const rt = X(r.ppgVs) > R - 120; return label(X(r.ppgVs) + (rt ? -15 : 15), Y(r.ap) + 4, `${r.year} ${r.name}`, rt ? 'end' : 'start') })}
      </svg>
    )
  }

  const r = hover && isOn(hover.r) ? hover.r : null
  return (
    <div style={{ position: 'relative' }}>
      {svg}
      {r && <TeamTip r={r} x={hover.x} y={hover.y} text={text} muted={muted} gridColor={gridColor} surface={surface} />}
    </div>
  )
}

// The hover box: one team-season's score and inputs (plus its draft slot when given).
function TeamTip({ r, x, y, pick, text, muted, gridColor, surface }) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1000
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const tipW = 240, tipH = pick ? 220 : 200
  const left = x + 14 + tipW > vw - 8 ? Math.max(8, x - tipW - 14) : x + 14
  const top = y + 14 + tipH > vh - 8 ? Math.max(8, y - tipH - 14) : y + 14
  const row = (k, v, sub) => (
    <tr><td style={{ padding: '2px 0', color: muted }}>{k}</td><td style={{ padding: '2px 0', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{v}{sub && <span style={{ color: muted }}> {sub}</span>}</td></tr>
  )
  return (
    <div style={{ position: 'fixed', left, top, width: tipW, pointerEvents: 'none', zIndex: 50, background: surface, color: text, border: `1px solid ${gridColor}`, borderRadius: 8, padding: '10px 12px', fontSize: 12, boxShadow: '0 6px 20px rgba(0,0,0,.2)' }}>
      <div style={{ fontWeight: 700, fontSize: 13 }}>{r.year} {r.name}</div>
      <div style={{ color: muted, marginBottom: 6 }}>{r.w}-{r.l}{r.result ? ` · ${r.result}` : ''}</div>
      <div style={{ fontSize: 20, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{r.score.toFixed(1)}</div>
      <div style={{ color: muted, marginBottom: 6 }}>#{r.rank} of {r.of} all-time</div>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <tbody>
          {pick != null && row('Draft slot', `1.${String(pick).padStart(2, '0')}`)}
          {row('PPG', r.ppg.toFixed(1), `vs ${r.lgPpg.toFixed(1)} (${signed(r.ppgVs)})`)}
          {row('Median', r.median.toFixed(1), `vs ${r.lgMed.toFixed(1)} (${signed(r.medVs)})`)}
          {row('All-play', `${r.ap.toFixed(1)}%`)}
          {row('Games', r.games)}
        </tbody>
      </table>
    </div>
  )
}

// ── Career arcs: one small chart per manager, power score by season ──
export function ManagerArcs({ rows, managers, outcome, marked, colorOf, d, effectiveMobile, text, muted, gridColor, surface }) {
  const drill = useDrill()
  const [hover, setHover] = useState(null)
  if (!rows?.length) return <p style={{ color: muted, fontSize: '12px' }}>Loading…</p>
  const pal = palette(d)
  const years = [...new Set(rows.map(r => r.year))].sort((a, b) => a - b)
  const W = 300, H = 150, L = 26, R = W - 8, T = 10, B = H - 20
  const X = yr => L + (years.indexOf(yr) / Math.max(1, years.length - 1)) * (R - L)
  const Y = v => B - (Math.max(LO, Math.min(HI, v)) - LO) / (HI - LO) * (B - T)
  const bySlug = {}
  rows.forEach(r => { (bySlug[r.slug] ||= []).push(r) })
  Object.values(bySlug).forEach(list => list.sort((a, b) => a.year - b.year))
  const path = list => list.map((r, i) => `${i ? 'L' : 'M'}${X(r.year).toFixed(1)},${Y(r.score).toFixed(1)}`).join('')
  // managers in order of career average power score
  const panels = managers
    .filter(([slug]) => bySlug[slug])
    .map(([slug, name]) => {
      const list = bySlug[slug]
      return { slug, name, list, avg: list.reduce((s, r) => s + r.score, 0) / list.length, best: list.reduce((a, b) => (b.score > a.score ? b : a)) }
    })
    .sort((a, b) => b.avg - a.avg)
  const others = Object.entries(bySlug)
  return (
    <div style={{ position: 'relative' }}>
      <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr 1fr' : 'repeat(3, 1fr)', gap: effectiveMobile ? '10px' : '16px' }}>
        {panels.map(p => (
          <div key={p.slug}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 2 }}>
              <span style={{ fontSize: effectiveMobile ? 12 : 13, fontWeight: 600, color: text }}>
                <i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: colorOf(p.slug), marginRight: 6 }} />{p.name}
              </span>
              <span style={{ fontSize: 11, color: muted }}>avg {p.avg.toFixed(1)}</span>
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}>
              {[25, 50, 75].map(v => (
                <g key={v}>
                  <line x1={L} x2={R} y1={Y(v)} y2={Y(v)} stroke={gridColor} strokeDasharray={v === 50 ? '4 3' : undefined} strokeWidth={v === 50 ? 1.5 : 1} />
                  <text x={L - 5} y={Y(v) + 3} textAnchor="end" fill={muted} fontSize={10}>{v}</text>
                </g>
              ))}
              {[years[0], years[years.length - 1]].map(yr => (
                <text key={yr} x={X(yr)} y={H - 4} textAnchor={yr === years[0] ? 'start' : 'end'} fill={muted} fontSize={10}>{yr}</text>
              ))}
              {others.filter(([slug]) => slug !== p.slug).map(([slug, list]) => (
                <path key={slug} d={path(list)} fill="none" stroke={muted} strokeOpacity={0.18} strokeWidth={1} />
              ))}
              <path d={path(p.list)} fill="none" stroke={colorOf(p.slug)} strokeWidth={2} />
              {p.list.map(r => {
                const big = r.champ || r.current
                const show = e => setHover({ r, x: e.clientX, y: e.clientY })
                // outside the season outcome filter: faded
                return (
                  <g key={r.id} opacity={outcome && !outcome(r) ? 0.2 : 1}>
                    {marked?.includes(r.id) && <circle cx={X(r.year)} cy={Y(r.score)} r={8} fill="none" stroke={pal.mark} strokeWidth={2.5} />}
                    <circle cx={X(r.year)} cy={Y(r.score)} r={big ? 4.5 : 3.5} fill={colorOf(p.slug)} stroke={r.champ ? pal.champ : r.current ? text : surface} strokeWidth={big ? 2 : 1.5} />
                    <circle cx={X(r.year)} cy={Y(r.score)} r={10} fill="transparent" style={{ cursor: 'pointer' }}
                      onMouseEnter={show} onMouseMove={show} onClick={() => drill.open({ type: 'team', id: r.id })} onMouseLeave={() => setHover(null)} />
                  </g>
                )
              })}
            </svg>
          </div>
        ))}
      </div>
      {hover && <TeamTip r={hover.r} x={hover.x} y={hover.y} text={text} muted={muted} gridColor={gridColor} surface={surface} />}
    </div>
  )
}

// ── Draft slot vs power score: does an early first-round pick help? ──
// picks: [{ season, manager_name, pick_in_round }] (first round only).
export function DraftSlotChart({ rows, picks, selected, colorOf, d, effectiveMobile, text, muted, gridColor, surface }) {
  const drill = useDrill()
  const [hover, setHover] = useState(null)
  if (!rows?.length || !picks?.length) return <p style={{ color: muted, fontSize: '12px' }}>Loading…</p>
  const pal = palette(d)
  // Draft names can be shorter than the manager's site name ("JM" for "JM/Cameron").
  const teamFor = (year, name) => rows.find(r => r.year === year && r.name === name)
    || rows.find(r => r.year === year && r.name.split('/')[0] === name)
  const pts = picks.map(p => {
    const r = teamFor(Number(p.season), p.manager_name)
    return r ? { r, pick: Number(p.pick_in_round) } : null
  }).filter(Boolean)
  if (!pts.length) return <p style={{ color: muted, fontSize: '12px' }}>No draft data matched.</p>
  const pick = selected ? new Set(selected) : null
  const isOn = q => !pick || pick.has(q.r.slug)
  const filtered = !!pick && pts.some(q => !pick.has(q.r.slug))
  const slots = Math.max(...pts.map(q => q.pick))
  const W = effectiveMobile ? 420 : 940, H = effectiveMobile ? 360 : 420
  const L = 44, R = W - 16, T = 16, B = H - 44
  const fs = effectiveMobile ? 12 : 11, rad = effectiveMobile ? 5 : 6
  const band = (R - L) / slots
  const cx = s => L + band * (s - 0.5)
  const yv = pts.map(q => q.r.score)
  const y0 = Math.floor(Math.min(...yv) / 10) * 10, y1 = Math.ceil(Math.max(...yv) / 10) * 10
  const Y = v => B - (v - y0) / (y1 - y0) * (B - T)
  // spread the dots in each slot sideways by season so they don't stack
  const yrs = [...new Set(pts.map(q => q.r.year))].sort((a, b) => a - b)
  const jx = q => cx(q.pick) + ((yrs.indexOf(q.r.year) / Math.max(1, yrs.length - 1)) - 0.5) * band * 0.55
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length
  const slotAvg = Array.from({ length: slots }, (_, i) => {
    const v = pts.filter(q => q.pick === i + 1).map(q => q.r.score)
    return v.length ? { slot: i + 1, avg: mean(v), n: v.length } : null
  }).filter(Boolean)
  // least-squares trend and correlation over every pick
  const xs = pts.map(q => q.pick), ys = pts.map(q => q.r.score)
  const mx = mean(xs), my = mean(ys)
  const sxy = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0)
  const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0), syy = ys.reduce((s, y) => s + (y - my) ** 2, 0)
  const slope = sxx ? sxy / sxx : 0, corr = sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0
  const fillOf = q => (filtered ? colorOf(q.r.slug) : scoreColor(q.r.score, pal))
  const layered = [...pts].sort((a, b) => (isOn(a) ? 1 : 0) - (isOn(b) ? 1 : 0))
  const yt = []
  for (let v = y0; v <= y1; v += 10) yt.push(v)
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}>
        {yt.map(v => (
          <g key={v}>
            <line x1={L} x2={R} y1={Y(v)} y2={Y(v)} stroke={gridColor} strokeDasharray={v === 50 ? '4 3' : undefined} strokeWidth={v === 50 ? 1.5 : 1} />
            <text x={L - 8} y={Y(v) + 4} textAnchor="end" fill={muted} fontSize={fs}>{v}</text>
          </g>
        ))}
        {slotAvg.map(a => (
          <g key={a.slot}>
            <text x={cx(a.slot)} y={B + 16} textAnchor="middle" fill={muted} fontSize={fs}>1.{String(a.slot).padStart(2, '0')}</text>
            <line x1={cx(a.slot) - band * 0.38} x2={cx(a.slot) + band * 0.38} y1={Y(a.avg)} y2={Y(a.avg)} stroke={text} strokeWidth={2.5} strokeLinecap="round" opacity={0.75} />
          </g>
        ))}
        <line x1={cx(1)} x2={cx(slots)} y1={Y(my + slope * (1 - mx))} y2={Y(my + slope * (slots - mx))} stroke={muted} strokeWidth={1.5} strokeDasharray="6 4" />
        <text x={(L + R) / 2} y={H - 6} textAnchor="middle" fill={muted} fontSize={fs}>First-round draft slot</text>
        <text x={R} y={T + 2} textAnchor="end" fill={muted} fontSize={fs}>{`correlation r = ${corr.toFixed(2)} · ${pts.length} picks`}</text>
        {layered.map(q => {
          const x = jx(q), y = Y(q.r.score)
          if (!isOn(q)) return <circle key={q.r.id} cx={x} cy={y} r={rad - 1} fill={filtered ? `rgb(${pal.mid.join(',')})` : scoreColor(q.r.score, pal)} opacity={filtered ? 0.45 : 0.18} />
          const big = q.r.champ
          const show = e => setHover({ q, x: e.clientX, y: e.clientY })
          return (
            <g key={q.r.id}>
              <circle cx={x} cy={y} r={(big ? rad + 1 : rad) + (hover?.q.r.id === q.r.id ? 3 : 0)} fill={fillOf(q)} stroke={big ? pal.champ : surface} strokeWidth={big ? 2.5 : 2} />
              <circle cx={x} cy={y} r={rad + 6} fill="transparent" style={{ cursor: 'pointer' }}
                onMouseEnter={show} onMouseMove={show} onClick={() => drill.open({ type: 'team', id: q.r.id })} onMouseLeave={() => setHover(null)} />
            </g>
          )
        })}
      </svg>
      {hover && isOn(hover.q) && <TeamTip r={hover.q.r} pick={hover.q.pick} x={hover.x} y={hover.y} text={text} muted={muted} gridColor={gridColor} surface={surface} />}
    </div>
  )
}
