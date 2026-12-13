'use client'
// All-time power score charts for the Graphs page: every team-season on the
// league's all-time scale (lib/powerScore.js), three ways. Hover (or tap) a dot
// for that team's inputs.
import { useState } from 'react'
import { buildPowerIndex } from '../lib/powerScore'

// One row per team-season with everything the charts and tooltip show.
export function powerRows(teams, matchups) {
  const { details } = buildPowerIndex(matchups, teams)
  const byId = Object.fromEntries(teams.map(t => [t.id, t]))
  const years = teams.map(t => t.season?.year).filter(Boolean)
  const currentYear = years.length ? Math.max(...years) : null
  return Object.entries(details).map(([id, x]) => {
    const t = byId[id]
    if (!t?.season?.year) return null
    const inProgress = t.season.year === currentYear && t.final_standing == null
    return {
      id, name: t.manager?.name || t.team_name || '?', slug: t.manager?.slug, year: t.season.year,
      w: t.wins, l: t.losses, result: t.playoff_result || (inProgress ? 'In progress' : ''),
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
  hi: hex(d ? '#4f9cf0' : '#1d5fbf'),
  lo: hex(d ? '#f08a4b' : '#d2521a'),
  champ: d ? '#d28e05' : '#f2a600',
})
// Orange below the all-time average (50), gray at it, blue above.
const scoreColor = (score, pal) => {
  const t = Math.max(-1, Math.min(1, (score - 50) / 35))
  const end = t >= 0 ? pal.hi : pal.lo
  const a = Math.abs(t) ** 0.8
  return `rgb(${pal.mid.map((m, i) => Math.round(m + (end[i] - m) * a)).join(',')})`
}
const signed = v => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`
const LO = 10, HI = 95

export function PowerLegend({ d, muted, text, current, managers }) {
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
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}><i style={ring(text)} />{current} team</span>
    </div>
  )
}

export default function PowerScoreChart({ variant, rows, selected, colorOf, d, effectiveMobile, text, muted, gridColor, surface }) {
  const [hover, setHover] = useState(null)
  if (!rows?.length) return <p style={{ color: muted, fontSize: '12px' }}>Loading…</p>
  const pal = palette(d)
  // Manager filter: teams outside it stay as faded dots without hover or labels,
  // so a selected team's all-time placement keeps its context.
  const pick = selected ? new Set(selected) : null
  const isOn = r => !pick || pick.has(r.slug)
  // Filtered to some managers: their dots take the manager's own color (the
  // filter button's) and everyone else fades to gray. All managers: score colors.
  const filtered = !!pick && rows.some(r => !pick.has(r.slug))
  const fillOf = r => (filtered && colorOf ? colorOf(r.slug) : scoreColor(r.score, pal))
  const W = effectiveMobile ? 420 : 940
  const fs = effectiveMobile ? 12 : 11
  const rad = effectiveMobile ? 5 : 6
  const ringOf = r => (r.champ ? pal.champ : r.current ? text : surface)
  // champions and the current season draw last, on top
  const shown = rows.filter(isOn)
  const rank = r => (isOn(r) ? 2 : 0) + (r.champ || r.current ? 1 : 0)
  const layered = [...rows].sort((a, b) => rank(a) - rank(b))
  const label = (x, y, s, anchor = 'middle', key) => (
    <text key={key || `${s}-${x}-${y}`} x={x} y={y} textAnchor={anchor} fill={text} fontSize={fs} fontWeight="600">{s}</text>
  )
  // a plain function, not a component, so dots aren't remounted on every hover
  const dot = (r, x, y) => {
    const big = r.champ || r.current
    const on = hover?.r.id === r.id
    const show = e => setHover({ r, x: e.clientX, y: e.clientY })
    if (!isOn(r)) return <circle key={r.id} cx={x} cy={y} r={rad - 1} fill={filtered ? `rgb(${pal.mid.join(',')})` : scoreColor(r.score, pal)} opacity={filtered ? 0.45 : 0.18} />
    return (
      <g key={r.id}>
        <circle cx={x} cy={y} r={(big ? rad + 1 : rad) + (on ? 3 : 0)} fill={fillOf(r)} stroke={ringOf(r)} strokeWidth={big ? 2.5 : 2} />
        <circle cx={x} cy={y} r={rad + 6} fill="transparent" style={{ cursor: 'pointer' }}
          onMouseEnter={show} onMouseMove={show} onClick={show} onMouseLeave={() => setHover(null)} />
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
    const RH = effectiveMobile ? 30 : 34, T = 24, L = 50, R = W - 16
    const H = T + years.length * RH + 28
    const X = xScale(LO, HI, L, R)
    const yOf = yr => T + years.indexOf(yr) * RH + RH / 2
    svg = (
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}>
        {scoreAxis(X, T, T + years.length * RH)}
        {years.map(yr => (
          <g key={yr}>
            <text x={L - 12} y={yOf(yr) + 4} textAnchor="end" fill={muted} fontSize={fs}>{yr}</text>
            <line x1={L} x2={R} y1={yOf(yr)} y2={yOf(yr)} stroke={gridColor} />
          </g>
        ))}
        {layered.map(r => dot(r, X(r.score), yOf(r.year)))}
        {shown.slice(0, 2).map(r => label(X(r.score), yOf(r.year) - 11, `${r.year} ${r.name}`, X(r.score) > R - 60 ? 'end' : 'middle'))}
      </svg>
    )
  } else if (variant === 'swarm') {
    const L = 20, R = W - 20, X = xScale(LO, HI, L, R), gap = 2 * rad + 2
    const placed = []
    const pts = [...rows].sort((a, b) => a.score - b.score).map(r => {
      const x = X(r.score)
      let off = 0, k = 0
      while (placed.some(p => Math.abs(p.x - x) < gap && Math.abs(p.off - off) < gap)) { k++; off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * gap }
      placed.push({ x, off })
      return { r, x, off }
    })
    const ext = Math.max(...pts.map(p => Math.abs(p.off))) + rad + 14
    const mid = ext + 52, H = mid + ext + 34
    // current-season names in two label lanes above the swarm
    const lanes = [18, 34], last = [-1e9, -1e9], minGap = effectiveMobile ? 64 : 70
    // on a phone there's only room to name the season's best and worst
    const cur = pts.filter(p => p.r.current && isOn(p.r)).sort((a, b) => a.x - b.x)
    const named = effectiveMobile ? cur.filter((p, i) => i === 0 || i === cur.length - 1) : cur
    const now = named.map(p => {
      let li = p.x - last[0] < minGap ? 1 : 0
      if (li === 1 && p.x - last[1] < minGap) li = 0
      last[li] = p.x
      return { ...p, ly: lanes[li] }
    })
    const byId = Object.fromEntries(pts.map(p => [p.r.id, p]))
    svg = (
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}>
        {scoreAxis(X, 46, H - 30, H - 38)}
        {now.map(p => <line key={`l${p.r.id}`} x1={p.x} x2={p.x} y1={p.ly + 4} y2={mid + p.off - 8} stroke={muted} strokeOpacity={0.5} />)}
        {layered.map(r => { const p = byId[r.id]; return dot(r, p.x, mid + p.off) })}
        {now.map(p => label(p.x, p.ly, p.r.name, 'middle', `n${p.r.id}`))}
        {shown.slice(0, 2).filter(r => !r.current).map((r, i) => { const p = byId[r.id]; return label(p.x, mid + p.off + (i === 0 ? -12 : 22), `${r.year} ${r.name}`, p.x > R - 60 ? 'end' : 'middle') })}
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
    const best = shown.filter(r => r.current)[0]
    const tagged = [shown[0], shown[1], best, shown[shown.length - 1]].filter((r, i, a) => r && a.findIndex(o => o?.id === r.id) === i)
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
        {tagged.map(r => { const rt = X(r.ppgVs) > R - 120; return label(X(r.ppgVs) + (rt ? -10 : 10), Y(r.ap) - 9, `${r.year} ${r.name}`, rt ? 'end' : 'start') })}
      </svg>
    )
  }

  const r = hover && isOn(hover.r) ? hover.r : null
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1000
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const tipW = 240, tipH = 200
  const left = hover ? (hover.x + 14 + tipW > vw - 8 ? Math.max(8, hover.x - tipW - 14) : hover.x + 14) : 0
  const top = hover ? (hover.y + 14 + tipH > vh - 8 ? Math.max(8, hover.y - tipH - 14) : hover.y + 14) : 0
  const row = (k, v, sub) => (
    <tr><td style={{ padding: '2px 0', color: muted }}>{k}</td><td style={{ padding: '2px 0', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{v}{sub && <span style={{ color: muted }}> {sub}</span>}</td></tr>
  )
  return (
    <div style={{ position: 'relative' }}>
      {svg}
      {r && (
        <div style={{ position: 'fixed', left, top, width: tipW, pointerEvents: 'none', zIndex: 50, background: surface, color: text, border: `1px solid ${gridColor}`, borderRadius: 8, padding: '10px 12px', fontSize: 12, boxShadow: '0 6px 20px rgba(0,0,0,.2)' }}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>{r.year} {r.name}</div>
          <div style={{ color: muted, marginBottom: 6 }}>{r.w}-{r.l}{r.result ? ` · ${r.result}` : ''}</div>
          <div style={{ fontSize: 20, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{r.score.toFixed(1)}</div>
          <div style={{ color: muted, marginBottom: 6 }}>#{r.rank} of {r.of} all-time</div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              {row('PPG', r.ppg.toFixed(1), `vs ${r.lgPpg.toFixed(1)} (${signed(r.ppgVs)})`)}
              {row('Median', r.median.toFixed(1), `vs ${r.lgMed.toFixed(1)} (${signed(r.medVs)})`)}
              {row('All-play', `${r.ap.toFixed(1)}%`)}
              {row('Games', r.games)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
