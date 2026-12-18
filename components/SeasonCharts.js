'use client'
import { orderBySeed } from '../lib/tiebreak'
import { useMemo, useRef, useState } from 'react'
import { useDrill } from './DrillDown'

// Charts about standings and playoffs. Inputs share one shape:
//   weeks: weeklyRows(...) from WeeklyCharts (one row per team per played regular-season week)
//   teams: teams rows with manager {name, slug}, season {year}, final_standing, playoff_seed,
//          made_playoffs, playoff_result, wins, losses

const ordinal = n => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}
const pct = v => `${Math.round(v * 100)}%`
const signed = v => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`
const isPlayed = m => m.home_score != null && m.away_score != null && (m.home_score > 0 || m.away_score > 0)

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
  const w = 240
  return (
    <div style={{
      position: 'absolute', left: Math.max(0, Math.min(tip.x + 14, (box.current?.clientWidth || 600) - w)), top: tip.y + 16, pointerEvents: 'none',
      background: d ? '#2b3242' : '#fff', border: `1px solid ${border}`, padding: '8px 10px', fontSize: '12px', color: text, lineHeight: 1.45, width: w, zIndex: 5,
    }}>
      {tip.lines.map((l, i) => <div key={i} style={{ fontWeight: i === 0 ? 600 : 400 }}>{l}</div>)}
    </div>
  )
}
const Toggle = ({ options, value, onChange, text, muted, border, d }) => (
  <div style={{ display: 'inline-flex', border: `1px solid ${border}` }}>
    {options.map(([v, l]) => (
      <button key={v} onClick={() => onChange(v)} style={{
        padding: '5px 10px', fontSize: '11px', cursor: 'pointer', fontFamily: "'Inter', sans-serif", border: 'none',
        background: value === v ? text : 'transparent', color: value === v ? (d ? '#1a1f2b' : '#fff') : muted,
      }}>{l}</button>
    ))}
  </div>
)

// season year -> is it finished (every team has a final standing)
export function completedYears(teams) {
  const by = {}
  teams.forEach(t => {
    const y = t.season?.year
    if (!y) return
    by[y] = (by[y] ?? true) && t.final_standing != null
  })
  return new Set(Object.entries(by).filter(([, done]) => done).map(([y]) => Number(y)))
}

// team id -> [{week, win, ap, s}] sorted by week
const gamesByTeam = weeks => {
  const g = {}
  weeks.forEach(w => { (g[w.tid] ||= []).push(w) })
  Object.values(g).forEach(a => a.sort((x, y) => x.week - y.week))
  return g
}

// Current-season standings with ESPN's seeding tiebreak (wins, head-to-head
// when every tied team met equally often, then points for: lib/tiebreak)
function currentStandings(weeks, year) {
  const wk = weeks.filter(w => w.year === year)
  const t = {}
  wk.forEach(w => {
    const r = (t[w.tid] ||= { tid: w.tid, slug: w.slug, mgr: w.mgr, w: 0, l: 0, pf: 0, n: 0 })
    r.n++; r.pf += w.s; if (w.win) r.w++; else if (w.s < w.o) r.l++
  })
  const list = Object.values(t)
  const n = list.length
  const ix = Object.fromEntries(list.map((r, i) => [r.tid, i]))
  const wins = list.map(r => r.w + (r.n - r.w - r.l) / 2)
  const h2h = new Int16Array(n * n)
  // opponent: the other row that week with the mirrored score
  const byWeek = {}
  wk.forEach(w => (byWeek[w.week] ||= []).push(w))
  Object.values(byWeek).forEach(rows => rows.forEach(a => {
    if (!a.win) return
    const b = rows.find(x => x !== a && x.s === a.o && x.o === a.s)
    if (b) h2h[ix[a.tid] * n + ix[b.tid]]++
  }))
  return orderBySeed(n, wins, list.map(r => r.pf), h2h).map((i, k) => ({ ...list[i], rank: k + 1 }))
}

const greenRamp = (v, d) => {
  const lo = d ? [52, 58, 72] : [233, 230, 223], hi = d ? [79, 191, 122] : [31, 138, 76]
  const a = Math.max(0, Math.min(1, v)) ** 0.85
  return `rgb(${lo.map((l, i) => Math.round(l + (hi[i] - l) * a)).join(',')})`
}

// ---- 1. Comeback odds: record after week N -> playoff / title rate
export function ComebackOdds({ weeks, teams, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [era, setEra] = useState('current')
  const [metric, setMetric] = useState('po')
  const done = useMemo(() => completedYears(teams), [teams])
  const spots = useMemo(() => {
    const s = {}
    teams.forEach(t => { if (t.made_playoffs) s[t.season.year] = (s[t.season.year] || 0) + 1 })
    return s
  }, [teams])
  const curSpots = Math.min(...Object.values(spots))
  const years = [...done].filter(y => era === 'all' || spots[y] === curSpots)
  const teamById = useMemo(() => Object.fromEntries(teams.map(t => [t.id, t])), [teams])
  const g = useMemo(() => gamesByTeam(weeks), [weeks])

  const { cells, maxN } = useMemo(() => {
    const c = {}
    let mx = 0
    Object.entries(g).forEach(([tid, games]) => {
      const t = teamById[tid]
      if (!t || !years.includes(t.season.year)) return
      let w = 0
      games.forEach((gm, i) => {
        if (gm.win) w++
        const n = i + 1
        if (n === games.length) return // the full season is the outcome, not a checkpoint
        mx = Math.max(mx, n)
        const k = `${n}|${w}`
        const cell = (c[k] ||= { n: 0, po: 0, ch: 0, ex: [] })
        cell.n++
        if (t.made_playoffs) cell.po++
        if (t.playoff_result === 'Champion') cell.ch++
        if (cell.ex.length < 4 && (t.made_playoffs || t.playoff_result === 'Champion')) cell.ex.push(`${t.manager?.name} ${t.season.year}`)
      })
    })
    return { cells: c, maxN: mx }
  }, [g, teamById, years.join(',')])

  const currentYear = Math.max(...teams.map(t => t.season?.year || 0))
  const live = !done.has(currentYear) ? currentStandings(weeks, currentYear) : []
  const liveN = live.length ? Math.max(...live.map(r => r.n)) : null
  const liveAt = {}
  live.forEach(r => { (liveAt[`${r.n}|${r.w}`] ||= []).push(r) })

  const cs = effectiveMobile ? 24 : 40, LW = effectiveMobile ? 44 : 64, T = 26
  const W = LW + (maxN + 1) * cs + 4, H = T + maxN * cs + 4
  const rate = c => (metric === 'po' ? c.po : c.ch) / c.n

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <Toggle options={[['po', 'Made playoffs'], ['ch', 'Won title']]} value={metric} onChange={setMetric} text={text} muted={muted} border={border} d={d} />
        <Toggle options={[['current', `${curSpots}-team playoff seasons`], ['all', 'All seasons']]} value={era} onChange={setEra} text={text} muted={muted} border={border} d={d} />
      </div>
      <div style={{ overflowX: 'auto' }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: W * 1.25, minWidth: effectiveMobile ? 360 : 0, display: 'block' }} onMouseLeave={hide}>
          <text x={LW + (maxN + 1) * cs / 2} y={10} textAnchor="middle" fontSize={10} fill={muted} letterSpacing="0.1em">WINS SO FAR</text>
          {Array.from({ length: maxN + 1 }, (_, w) => (
            <text key={w} x={LW + w * cs + cs / 2} y={T - 4} textAnchor="middle" fontSize={effectiveMobile ? 8 : 10} fill={muted}>{w}</text>
          ))}
          {Array.from({ length: maxN }, (_, i) => {
            const n = i + 1, y = T + i * cs
            return (
              <g key={n}>
                <text x={LW - 6} y={y + cs / 2 + 3} textAnchor="end" fontSize={effectiveMobile ? 8 : 10} fill={muted}>{effectiveMobile ? `wk ${n}` : `after wk ${n}`}</text>
                {Array.from({ length: n + 1 }, (_, w) => {
                  const c = cells[`${n}|${w}`]
                  const here = liveAt[`${n}|${w}`] || []
                  const x = LW + w * cs
                  return (
                    <g key={w} style={{ cursor: c || here.length ? 'pointer' : 'default' }} onClick={() => (c || here.length) && drill.open({ type: 'record', n, w, years })} onMouseMove={e => show(e, c
                      ? [`${w}-${n - w} after week ${n}`, `${c.n} team${c.n === 1 ? '' : 's'}: ${c.po} made playoffs (${pct(c.po / c.n)}), ${c.ch} won the title (${pct(c.ch / c.n)})`,
                        ...(here.length ? [`Now: ${here.map(r => r.mgr).join(', ')}`] : []),
                        ...(c.ex.length ? [`e.g. ${c.ex.join(', ')}`] : [])]
                      : [`${w}-${n - w} after week ${n}`, 'No team has had this record here.', ...(here.length ? [`Now: ${here.map(r => r.mgr).join(', ')}`] : [])])}>
                      <rect x={x + 1} y={y + 1} width={cs - 2} height={cs - 2} rx={2} fill={c ? greenRamp(rate(c), d) : 'none'} stroke={c ? 'none' : border} strokeDasharray={c ? undefined : '2 2'} />
                      {c && !effectiveMobile && <text x={x + cs / 2} y={y + cs / 2 + 4} textAnchor="middle" fontSize={10} fill={rate(c) > 0.55 ? '#fff' : text}>{pct(rate(c))}</text>}
                      {here.map((r, k) => (
                        <circle key={r.tid} cx={x + 6 + (k % 4) * 6} cy={y + 6 + Math.floor(k / 4) * 6} r={effectiveMobile ? 2.5 : 3.2} fill={colorOf(r.slug)} stroke={d ? 'var(--fc-card)' : '#fff'} strokeWidth={1} />
                      ))}
                    </g>
                  )
                })}
              </g>
            )
          })}
        </svg>
      </div>
      <p style={{ fontSize: '11px', color: muted, marginTop: '10px', lineHeight: 1.5 }}>
        Each cell is a record after that many weeks; the number is how often teams with that record {metric === 'po' ? 'made the playoffs' : 'won the title'} in finished seasons ({years.length} season{years.length === 1 ? '' : 's'}). Small cells can rest on one or two teams, so hover for the count.
        {liveN ? ` Colored dots are this season's teams at their current record (after week ${liveN}).` : ''}
        {era === 'all' ? ` Older seasons let ${Math.max(...Object.values(spots))} of 10 teams into the playoffs, which inflates playoff rates.` : ''}
      </p>
      {live.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr 1fr' : 'repeat(5, 1fr)', gap: '6px', marginTop: '12px' }}>
          {live.map(r => {
            const c = cells[`${r.n}|${r.w}`]
            return (
              <div key={r.tid} style={{ border: `1px solid ${border}`, padding: '6px 8px', fontSize: '11px', color: text }}>
                <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: colorOf(r.slug), marginRight: 5 }} />
                {r.mgr} <span style={{ color: muted }}>{r.w}-{r.l}</span>
                <div style={{ fontSize: '15px', fontVariantNumeric: 'tabular-nums', marginTop: '2px' }}>{c ? pct(rate(c)) : '—'}</div>
                <div style={{ fontSize: '10px', color: muted }}>{c ? `${c.n} past team${c.n === 1 ? '' : 's'}` : 'no past team at this record'}</div>
              </div>
            )
          })}
        </div>
      )}
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 2. Playoff performance
export function PlayoffPerformance({ playoffMatchups, weeks, teams, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const teamById = useMemo(() => Object.fromEntries(teams.map(t => [t.id, t])), [teams])
  const data = useMemo(() => {
    // regular-season PPG by team
    const reg = {}
    weeks.forEach(w => { const r = (reg[w.tid] ||= { s: 0, n: 0 }); r.s += w.s; r.n++ })
    // 2017-18 store some playoff games twice (once with home/away swapped): keep one.
    const seen = new Set(), raw = []
    playoffMatchups.forEach(m => {
      if (!isPlayed(m)) return
      const h = teamById[m.home_team?.id ?? m.home_team_id], a = teamById[m.away_team?.id ?? m.away_team_id]
      if (!h || !a) return
      const k = `${h.season.year}|${m.week}|${[h.id, a.id].sort().join('|')}`
      if (seen.has(k)) return
      seen.add(k)
      raw.push({ year: h.season.year, week: m.week, h, a, hs: m.home_score, as: m.away_score })
    })
    // Early seasons played two-week playoff rounds (weeks 11, 13, 15), so a
    // score there is two weeks of points. Count those rounds as two weeks.
    const span = {}
    const wks = {}
    raw.forEach(g => { (wks[g.year] ||= new Set()).add(g.week) })
    Object.entries(wks).forEach(([y, set]) => {
      const w = [...set].sort((a, b) => a - b)
      span[y] = w.length > 1 && w.every((x, i) => i === 0 || x - w[i - 1] === 2) ? 2 : 1
    })
    const games = raw.filter(g => g.h.made_playoffs && g.a.made_playoffs) // winners' side only
      .map(g => ({ ...g, span: span[g.year] }))
    const mgr = {}
    const add = (t, s, o, won, sp) => {
      const k = t.manager?.slug
      const r = (mgr[k] ||= { slug: k, name: t.manager?.name, w: 0, l: 0, deltas: [], titles: 0, finals: 0, apps: new Set() })
      if (won) r.w++; else r.l++
      const rp = reg[t.id]
      if (rp?.n) r.deltas.push((s / sp / (rp.s / rp.n) - 1) * 100)
    }
    games.forEach(g => { add(g.h, g.hs, g.as, g.hs > g.as, g.span); add(g.a, g.as, g.hs, g.as > g.hs, g.span) })
    teams.forEach(t => {
      if (!t.made_playoffs) return
      const r = mgr[t.manager?.slug]
      if (!r) return
      r.apps.add(t.season.year)
      if (t.playoff_result === 'Champion') { r.titles++; r.finals++ }
      if (t.playoff_result === 'Runner Up') r.finals++
    })
    const rows = Object.values(mgr).map(r => ({ ...r, apps: r.apps.size, delta: r.deltas.length ? r.deltas.reduce((a, b) => a + b, 0) / r.deltas.length : 0 }))
      .sort((a, b) => b.delta - a.delta)
    // seeds
    const seeds = {}
    teams.forEach(t => {
      if (!t.made_playoffs || t.playoff_seed == null || t.final_standing == null) return
      const s = (seeds[t.playoff_seed] ||= { seed: t.playoff_seed, n: 0, titles: 0, finals: 0, fin: 0 })
      s.n++; s.fin += t.final_standing
      if (t.playoff_result === 'Champion') { s.titles++; s.finals++ }
      if (t.playoff_result === 'Runner Up') s.finals++
    })
    const upsets = games.map(g => {
      const [win, lose, ws, ls] = g.hs > g.as ? [g.h, g.a, g.hs, g.as] : [g.a, g.h, g.as, g.hs]
      return { ...g, win, lose, ws, ls, gap: (win.playoff_seed ?? 0) - (lose.playoff_seed ?? 0) }
    }).filter(u => u.gap > 0 && u.win.playoff_seed != null && u.lose.playoff_seed != null)
      .sort((a, b) => b.gap - a.gap || b.year - a.year)
    return { rows, seeds: Object.values(seeds).sort((a, b) => a.seed - b.seed), upsets, nGames: games.length }
  }, [playoffMatchups, weeks, teams, teamById])

  const { rows, seeds, upsets } = data
  const mx = Math.max(10, ...rows.map(r => Math.abs(r.delta)))
  const LW = effectiveMobile ? 92 : 110, half = effectiveMobile ? 110 : 230, rh = 26, RW = effectiveMobile ? 70 : 150
  const W = LW + half * 2 + RW, H = 24 + rows.length * rh, cx = LW + half
  const lo = d ? '#ef6b5e' : '#c0392b', hi = d ? '#4fbf7a' : '#1f8a4c'
  const td = { padding: '6px 8px', borderBottom: `1px solid ${border}`, fontSize: '12px', color: text }
  const th = { ...td, fontSize: '10px', letterSpacing: '0.12em', textTransform: 'uppercase', color: muted }
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>Playoff scoring vs. own regular season</p>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onMouseLeave={hide}>
        <text x={cx - 8} y={12} textAnchor="end" fontSize={10} fill={lo}>← scores less in playoffs</text>
        <text x={cx + 8} y={12} fontSize={10} fill={hi}>scores more →</text>
        {!effectiveMobile && <text x={W - 4} y={12} textAnchor="end" fontSize={10} fill={muted}>PLAYOFF W-L · TITLES</text>}
        {rows.map((r, i) => {
          const y = 20 + i * rh, wdt = Math.abs(r.delta) / mx * (half - 60)
          return (
            <g key={r.slug} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'manager', slug: r.slug })} onMouseMove={e => show(e, [r.name, `${r.apps} playoff trip${r.apps === 1 ? '' : 's'}, ${r.w}-${r.l} in playoff games`, `playoff PPG ${signed(r.delta)} vs. their regular season`, `${r.finals} final${r.finals === 1 ? '' : 's'}, ${r.titles} title${r.titles === 1 ? '' : 's'}`])}>
              <text x={LW - 10} y={y + 13} textAnchor="end" fontSize={11} fill={text}>{r.name}</text>
              <rect x={r.delta >= 0 ? cx + 1 : cx - 1 - wdt} y={y + 3} width={Math.max(wdt, 0.5)} height={14} rx={2} fill={r.delta >= 0 ? hi : lo} />
              <text x={r.delta >= 0 ? cx + wdt + 6 : cx - wdt - 6} y={y + 14} textAnchor={r.delta >= 0 ? 'start' : 'end'} fontSize={10} fill={muted}>{signed(r.delta)}</text>
              <text x={W - 4} y={y + 14} textAnchor="end" fontSize={11} fill={text}>{r.w}-{r.l}{effectiveMobile ? '' : ` · ${'🏆'.repeat(r.titles) || '—'}`}</text>
            </g>
          )
        })}
        <line x1={cx} x2={cx} y1={18} y2={H} stroke={text} strokeOpacity={0.3} />
      </svg>
      <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1fr 1.4fr', gap: '24px', marginTop: '24px' }}>
        <div>
          <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>How each seed does</p>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr><td style={th}>Seed</td><td style={{ ...th, textAlign: 'right' }}>Titles</td><td style={{ ...th, textAlign: 'right' }}>Finals</td><td style={{ ...th, textAlign: 'right' }}>Avg finish</td></tr></thead>
            <tbody>{seeds.map(s => (
              <tr key={s.seed} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'seed', seed: s.seed })}>
                <td style={td}>{ordinal(s.seed)} <span style={{ color: muted }}>({s.n})</span></td>
                <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{s.titles} <span style={{ color: muted, marginLeft: 4 }}>({pct(s.titles / s.n)})</span></td>
                <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{s.finals}</td>
                <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{(s.fin / s.n).toFixed(1)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div>
          <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>Biggest seed upsets</p>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <tbody>{upsets.slice(0, 8).map((u, i) => (
              <tr key={i} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'game', tid: u.win.id, week: u.week, playoff: true })}>
                <td style={{ ...td, color: muted }}>{u.year}</td>
                <td style={td}>
                  <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: colorOf(u.win.manager?.slug), marginRight: 5 }} />
                  {u.win.manager?.name} <span style={{ color: muted }}>({u.win.playoff_seed})</span> over {u.lose.manager?.name} <span style={{ color: muted }}>({u.lose.playoff_seed})</span>
                </td>
                <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{u.ws.toFixed(1)}-{u.ls.toFixed(1)}{u.span === 2 ? <span style={{ color: muted }}> (2 wks)</span> : ''}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
      <p style={{ fontSize: '11px', color: muted, marginTop: '12px', lineHeight: 1.5 }}>
        Playoff games here are games between two playoff teams (title bracket and placement games), {data.nGames} in all; consolation-bracket games are left out. 2017-2020 playoff rounds lasted two weeks, so those scores are halved before comparing.
        Playoff scoring is compared with the same team&apos;s regular-season PPG, so it is not hurt by an era with lower scoring. A handful of games per manager, so expect noise.
      </p>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 7. Standings race: rank by record each week
export function StandingsRace({ weeks, teams, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const years = useMemo(() => [...new Set(weeks.map(w => w.year))].sort((a, b) => b - a), [weeks])
  const [year, setYear] = useState(null)
  const [hover, setHover] = useState(null)
  const y = year ?? years[0]
  const teamById = useMemo(() => Object.fromEntries(teams.map(t => [t.id, t])), [teams])
  const { lines, nW, spots } = useMemo(() => {
    const wk = weeks.filter(w => w.year === y)
    const nW = Math.max(...wk.map(w => w.week))
    const acc = {}
    const lines = {}
    for (let n = 1; n <= nW; n++) {
      wk.filter(w => w.week === n).forEach(w => {
        const a = (acc[w.tid] ||= { w: 0, l: 0, pf: 0 })
        if (w.win) a.w++; else a.l++
        a.pf += w.s
      })
      Object.entries(acc).sort((a, b) => b[1].w - a[1].w || b[1].pf - a[1].pf).forEach(([tid, a], i) => {
        const t = teamById[tid]
        ;(lines[tid] ||= { tid, slug: t?.manager?.slug, mgr: t?.manager?.name || '?', t, pts: [] }).pts.push({ n, rank: i + 1, w: a.w, l: a.l, pf: a.pf })
      })
    }
    const spots = teams.filter(t => t.season?.year === y && t.made_playoffs).length
    return { lines: Object.values(lines), nW, spots }
  }, [weeks, y, teamById, teams])
  const N = lines.length
  const W = 760, L = effectiveMobile ? 96 : 110, R = effectiveMobile ? 96 : 130, T = 18, B = 26
  const H = T + B + N * (effectiveMobile ? 26 : 30)
  const X = n => L + (n - 1) / Math.max(nW - 1, 1) * (W - L - R)
  const Y = r => T + (r - 0.5) / N * (H - T - B)
  const selectStyle = { background: 'transparent', border: `1px solid ${border}`, color: text, padding: '6px 10px', fontSize: '12px', fontFamily: "'Inter', sans-serif" }
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <select value={y} onChange={e => setYear(Number(e.target.value))} style={{ ...selectStyle, marginBottom: '12px' }}>
        {years.map(yy => <option key={yy} value={yy}>{yy}</option>)}
      </select>
      <div style={{ overflowX: 'auto' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', minWidth: effectiveMobile ? 640 : 0, display: 'block' }} onMouseLeave={() => { hide(); setHover(null) }}>
        {spots > 0 && spots < N && (
          <>
            <line x1={L} x2={W - R} y1={(Y(spots) + Y(spots + 1)) / 2} y2={(Y(spots) + Y(spots + 1)) / 2} stroke={text} strokeOpacity={0.35} strokeDasharray="4 3" />
            <text x={W - R} y={(Y(spots) + Y(spots + 1)) / 2 - 4} textAnchor="end" fontSize={9} fill={muted}>playoff line</text>
          </>
        )}
        {[1, Math.ceil(nW / 2), nW].map(n => <text key={n} x={X(n)} y={H - 8} textAnchor="middle" fontSize={10} fill={muted}>wk {n}</text>)}
        {[...lines].sort((a, b) => (hover === a.tid) - (hover === b.tid)).map(l => {
          const hot = hover === l.tid, dim = hover && !hot
          const last = l.pts[l.pts.length - 1], first = l.pts[0]
          return (
            <g key={l.tid} opacity={dim ? 0.18 : 1} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'team', id: l.tid })} onMouseMove={e => { setHover(l.tid); show(e, [`${l.mgr} · ${y}`, `${ordinal(last.rank)} after week ${last.n} (${last.w}-${last.l})`, `best ${ordinal(Math.min(...l.pts.map(p => p.rank)))}, worst ${ordinal(Math.max(...l.pts.map(p => p.rank)))}`, ...(l.t?.playoff_result ? [`finished: ${l.t.playoff_result}`] : [])]) }}>
              <path d={'M' + l.pts.map(p => `${X(p.n)},${Y(p.rank)}`).join('L')} fill="none" stroke={colorOf(l.slug)} strokeWidth={hot ? 4 : 2.5} strokeLinejoin="round" />
              {l.pts.map(p => <circle key={p.n} cx={X(p.n)} cy={Y(p.rank)} r={hot ? 4 : 3} fill={colorOf(l.slug)} stroke={d ? 'var(--fc-card)' : 'var(--fc-card)'} strokeWidth={1.5} />)}
              <text x={L - 8} y={Y(first.rank) + 4} textAnchor="end" fontSize={11} fill={text}>{l.mgr}</text>
              <text x={W - R + 8} y={Y(last.rank) + 4} fontSize={11} fill={text} fontWeight={l.t?.playoff_result === 'Champion' ? 600 : 400}>{ordinal(last.rank)} {l.mgr}{l.t?.playoff_result === 'Champion' ? ' 🏆' : ''}</text>
            </g>
          )
        })}
      </svg>
      </div>
      <p style={{ fontSize: '11px', color: muted, marginTop: '8px' }}>Rank by record after each week, ties broken by points for. Hover a line to follow one team.</p>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

const corr = (a, b) => {
  const n = a.length
  if (n < 3) return null
  const ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n
  let num = 0, da = 0, db = 0
  for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2 }
  return da && db ? num / Math.sqrt(da * db) : null
}

// ---- 9. When the standings stop lying
export function StandingsSignal({ weeks, teams, d, text, muted, border, effectiveMobile, colorOf }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [pick, setPick] = useState(5)
  const done = useMemo(() => completedYears(teams), [teams])
  const g = useMemo(() => gamesByTeam(weeks), [weeks])
  const teamById = useMemo(() => Object.fromEntries(teams.map(t => [t.id, t])), [teams])
  const curve = useMemo(() => {
    const out = []
    for (let n = 1; n < 20; n++) {
      const rec = [], ap = [], post = [], who = []
      Object.entries(g).forEach(([tid, games]) => {
        if (!done.has(games[0].year) || games.length < n + 3) return
        const pre = games.slice(0, n), rest = games.slice(n)
        rec.push(pre.filter(x => x.win).length / n)
        ap.push(pre.reduce((s, x) => s + x.ap, 0) / n)
        post.push(rest.reduce((s, x) => s + x.ap, 0) / rest.length)
        who.push(teamById[tid])
      })
      if (rec.length < 20) break
      out.push({ n, rRec: corr(rec, post), rAp: corr(ap, post), count: rec.length, rec, ap, post, who })
    }
    return out
  }, [g, done, teamById])
  if (!curve.length) return null
  const sel = curve.find(c => c.n === pick) || curve[curve.length - 1]
  const W = 380, H = 250, L = 36, R = 12, T = 16, B = 36
  const maxN = curve[curve.length - 1].n
  const X = n => L + (n - 1) / Math.max(maxN - 1, 1) * (W - L - R)
  const Y = r => T + (1 - (r + 0.2) / 1.2) * (H - T - B)
  const recC = d ? '#f08a4b' : '#d2521a', apC = d ? '#4f9cf0' : '#1d5fbf'
  const SX = v => L + v * (W - L - R), SY = v => T + (1 - v) * (H - T - B)
  const path = key => 'M' + curve.filter(c => c[key] != null).map(c => `${X(c.n)},${Y(c[key])}`).join('L')
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1fr 1fr', gap: '20px' }}>
        <div>
          <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '6px' }}>How well week N predicts the rest of the season</p>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onMouseLeave={hide}>
            {[0, 0.25, 0.5, 0.75, 1].map(v => (
              <g key={v}>
                <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={text} strokeOpacity={v === 0 ? 0.35 : 0.08} />
                <text x={L - 5} y={Y(v) + 3} textAnchor="end" fontSize={9} fill={muted}>{v.toFixed(2)}</text>
              </g>
            ))}
            {curve.map(c => <text key={c.n} x={X(c.n)} y={H - 18} textAnchor="middle" fontSize={9} fill={muted}>{c.n}</text>)}
            <text x={(L + W - R) / 2} y={H - 3} textAnchor="middle" fontSize={9} fill={muted}>weeks played</text>
            <path d={path('rRec')} fill="none" stroke={recC} strokeWidth={2} />
            <path d={path('rAp')} fill="none" stroke={apC} strokeWidth={2} />
            {curve.map(c => (
              <g key={c.n} style={{ cursor: 'pointer' }} onClick={() => setPick(c.n)}
                onMouseMove={e => show(e, [`After ${c.n} week${c.n === 1 ? '' : 's'} (${c.count} team-seasons)`, `record to date: r = ${c.rRec?.toFixed(2)}`, `all-play to date: r = ${c.rAp?.toFixed(2)}`, 'Click to see the teams'])}>
                <rect x={X(c.n) - 10} y={T} width={20} height={H - T - B} fill="transparent" />
                {c.rRec != null && <circle cx={X(c.n)} cy={Y(c.rRec)} r={c.n === sel.n ? 5 : 3.5} fill={recC} />}
                {c.rAp != null && <circle cx={X(c.n)} cy={Y(c.rAp)} r={c.n === sel.n ? 5 : 3.5} fill={apC} />}
              </g>
            ))}
          </svg>
          <div style={{ display: 'flex', gap: '14px', fontSize: '11px', color: muted, flexWrap: 'wrap' }}>
            <span><span style={{ display: 'inline-block', width: 14, height: 2, background: recC, verticalAlign: 3, marginRight: 5 }} />record to date</span>
            <span><span style={{ display: 'inline-block', width: 14, height: 2, background: apC, verticalAlign: 3, marginRight: 5 }} />all-play % to date</span>
          </div>
        </div>
        <div>
          <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '6px' }}>After week {sel.n}: all-play so far vs. the rest of the season</p>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onMouseLeave={hide}>
            {[0, 0.5, 1].map(v => (
              <g key={v}>
                <line x1={L} x2={W - R} y1={SY(v)} y2={SY(v)} stroke={text} strokeOpacity={0.08} />
                <line x1={SX(v)} x2={SX(v)} y1={T} y2={H - B} stroke={text} strokeOpacity={0.08} />
                <text x={L - 5} y={SY(v) + 3} textAnchor="end" fontSize={9} fill={muted}>{v * 100}%</text>
                <text x={SX(v)} y={H - 22} textAnchor="middle" fontSize={9} fill={muted}>{v * 100}%</text>
              </g>
            ))}
            <line x1={SX(0)} y1={SY(0)} x2={SX(1)} y2={SY(1)} stroke={text} strokeOpacity={0.25} strokeDasharray="3 3" />
            <text x={(L + W - R) / 2} y={H - 3} textAnchor="middle" fontSize={9} fill={muted}>all-play % through week {sel.n}</text>
            {sel.ap.map((v, i) => (
              <circle key={i} cx={SX(v)} cy={SY(sel.post[i])} r={4} style={{ cursor: 'pointer' }} onClick={() => sel.who[i] && drill.open({ type: 'team', id: sel.who[i].id })} fill={colorOf(sel.who[i]?.manager?.slug)} fillOpacity={0.8} stroke={d ? 'var(--fc-card)' : 'var(--fc-card)'} strokeWidth={1}
                onMouseMove={e => show(e, [`${sel.who[i]?.manager?.name} ${sel.who[i]?.season?.year}`, `all-play through week ${sel.n}: ${pct(v)}`, `rest of season: ${pct(sel.post[i])}`, `finished ${sel.who[i]?.final_standing ? ordinal(sel.who[i].final_standing) : '—'}`])} />
            ))}
          </svg>
          <p style={{ fontSize: '11px', color: muted }}>Dashed line = played the same the rest of the way. Points far from it are teams that turned around.</p>
        </div>
      </div>
      <p style={{ fontSize: '11px', color: muted, marginTop: '12px', lineHeight: 1.5 }}>
        r is the correlation (0 = no signal, 1 = perfect) between how a team did through week N and its all-play % over the rest of that regular season, in finished seasons.
        The rest-of-season target excludes the weeks already played, so the curve does not rise just because the two overlap. Weeks past the shorter early seasons use fewer team-seasons and are noisier.
      </p>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 10. Championship DNA
// Each row's bar is the value most champions reached: the line ceil(75%) of
// them cleared (7 of 9). Better than the bar counts as a pass, however far
// past it; the one-off outliers (a 6-seed champion) fall short on purpose.
const DNA_SHARE = 0.75
export function ChampionDNA({ rows, teams, weeks, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const done = useMemo(() => completedYears(teams), [teams])
  const teamById = useMemo(() => Object.fromEntries(teams.map(t => [t.id, t])), [teams])
  const currentYear = Math.max(...teams.map(t => t.season?.year || 0))
  const live = !done.has(currentYear)
  const liveRank = useMemo(() => Object.fromEntries((live ? currentStandings(weeks, currentYear) : []).map(r => [r.tid, r.rank])), [weeks, live, currentYear])
  // floor: average of a team's three worst regular-season weeks, % vs that week's league average
  const floorOf = useMemo(() => {
    const by = {}
    weeks.forEach(w => (by[w.tid] ||= []).push(w.vs))
    return Object.fromEntries(Object.entries(by).map(([id, v]) => {
      const lo = [...v].sort((a, b) => a - b).slice(0, 3)
      return [id, lo.length === 3 ? (lo[0] + lo[1] + lo[2]) / 3 : null]
    }))
  }, [weeks])
  const items = rows.map(r => {
    const t = teamById[r.id] || {}
    return {
      ...r, t, done: done.has(r.year),
      seed: done.has(r.year) ? t.playoff_seed ?? t.final_standing : liveRank[r.id],
      floor: floorOf[r.id] ?? null,
    }
  })
  const metrics = [
    ['seed', 'Regular-season seed', v => ordinal(v), true, [1, 10]],
    ['ap', 'All-play %', v => `${v.toFixed(1)}%`, false, null],
    ['ppgVs', 'PPG vs. league', v => signed(v), false, null],
    ['score', 'Power score', v => v.toFixed(1), false, null],
    ['floor', 'Floor (3 worst weeks)', v => signed(v), false, null],
  ]
  // the season shown against the bars: this season by default, or any past one
  const years = [...new Set(items.map(i => i.year))].sort((a, b) => b - a)
  const [year, setYear] = useState(currentYear)
  const isLive = year === currentYear && live
  // a past season is judged against the other champions only, so its own
  // champion doesn't help set the bar it is measured by
  const allChamps = items.filter(i => i.done && i.champ)
  const champs = allChamps.filter(i => i.year !== year)
  const W = 760, L = effectiveMobile ? 96 : 150, R = 16, rh = 78
  const H = 10 + metrics.length * rh
  // bar per metric: the value ceil(DNA_SHARE * champs) champions reached, in the "better" direction
  const barsFrom = list => Object.fromEntries(metrics.map(([k, , , reverse]) => {
    const v = list.map(c => c[k]).filter(x => x != null).sort((a, b) => (reverse ? a - b : b - a))
    const need = Math.ceil(v.length * DNA_SHARE)
    return [k, v.length ? { at: v[need - 1], need, of: v.length } : null]
  }))
  const reverseOf = Object.fromEntries(metrics.map(([k, , , r]) => [k, r]))
  const passes = (b, i, k) => (i[k] == null || !b[k] ? null : reverseOf[k] ? i[k] <= b[k].at : i[k] >= b[k].at)
  const bars = barsFrom(champs)
  const inside = (i, k) => passes(bars, i, k)
  // track record uses every champion's bars, whichever season is shown
  const hist = (() => {
    const allBars = barsFrom(allChamps)
    const fin = items.filter(i => i.done && metrics.every(([k]) => passes(allBars, i, k) != null))
    const all = fin.filter(i => metrics.every(([k]) => passes(allBars, i, k)))
    return { all: all.length, allWon: all.filter(i => i.champ).length, rest: fin.length - all.length, restWon: fin.filter(i => i.champ).length - all.filter(i => i.champ).length }
  })()
  const fits = items.filter(i => i.year === year).map(i => ({ ...i, ok: metrics.filter(([k]) => inside(i, k)).length }))
    .sort((a, b) => b.ok - a.ok || b.score - a.score)
  const [pick, setPick] = useState(null)
  const sel = fits.find(i => i.slug === pick) || fits[0] || null
  const resultOf = i => (i.champ ? '🏆 Champion' : i.t.playoff_result || (i.t.final_standing ? `finished ${ordinal(i.t.final_standing)}` : ''))
  const good = d ? '#4fbf7a' : '#1f8a4c', bad = d ? '#ef6b5e' : '#c0392b'
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '12px' }}>
        <span style={{ fontSize: '11px', color: muted }}>Season</span>
        <Toggle options={years.map(y => [y, String(y)])} value={year} onChange={y => { setYear(y); setPick(null) }} text={text} muted={muted} border={border} d={d} />
      </div>
      <div style={{ overflowX: 'auto' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', minWidth: effectiveMobile ? 660 : 0, display: 'block' }} onMouseLeave={hide}>
        {metrics.map(([k, label, fmt, reverse, fixed], mi) => {
          const all = items.map(i => i[k]).filter(v => v != null)
          const [mn, mx] = fixed || [Math.min(...all), Math.max(...all)]
          const X = v => reverse ? L + (mx - v) / (mx - mn || 1) * (W - L - R) : L + (v - mn) / (mx - mn || 1) * (W - L - R)
          const y = 14 + mi * rh + rh / 2
          const b = bars[k]
          const better = reverse ? mn : mx
          return (
            <g key={k}>
              <text x={L - 12} y={y - 4} textAnchor="end" fontSize={effectiveMobile ? 10 : 12} fill={text}>{label}</text>
              <text x={L - 12} y={y + 10} textAnchor="end" fontSize={effectiveMobile ? 8 : 9} fill={muted}>{b ? `${b.need} of ${b.of} champs: ${fmt(b.at)}${reverse ? ' or better' : '+'}` : ''}</text>
              {sel && (
                <text x={L - 12} y={y + 24} textAnchor="end" fontSize={effectiveMobile ? 8.5 : 10} fontWeight={600} fill={inside(sel, k) == null ? muted : inside(sel, k) ? good : bad}>
                  {sel[k] == null ? `${sel.name}: no data` : `${sel.name}: ${fmt(sel[k])} ${inside(sel, k) ? '✓ meets it' : '✗ short'}`}
                </text>
              )}
              {b && <rect x={Math.min(X(b.at), X(better)) - 4} y={y - 18} width={Math.abs(X(better) - X(b.at)) + 8} height={36} rx={4} fill={d ? 'rgba(210,142,5,0.16)' : 'rgba(242,166,0,0.16)'} />}
              <line x1={L} x2={W - R} y1={y} y2={y} stroke={text} strokeOpacity={0.12} />
              <text x={L} y={y + 34} fontSize={8.5} fill={muted}>{reverse ? 'worse' : 'lower'}</text>
              <text x={W - R} y={y + 34} textAnchor="end" fontSize={8.5} fill={muted}>{reverse ? 'better' : 'higher'}</text>
              {items.filter(i => i[k] != null && i.done && !i.champ && i.year !== year).map((i, idx, arr) => {
                // discrete measures (seed, slot) stack dots above/below the line so champions don't hide them
                const same = fixed ? arr.slice(0, idx).filter(o => o[k] === i[k]).length : (i.year * 7 + i.rank) % 9
                const off = fixed ? (same % 2 ? 1 : -1) * (8 + Math.floor(same / 2) * 4) : (same - 4) * 1.1
                return (
                <circle key={i.id} cx={X(i[k])} cy={y + off} r={3} fill={muted} fillOpacity={0.35} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'team', id: i.id })}
                  onMouseMove={e => show(e, [`${i.name} ${i.year}`, `${label}: ${fmt(i[k])}`, i.t.playoff_result || `finished ${i.t.final_standing ? ordinal(i.t.final_standing) : '—'}`])} />
                )
              })}
              {champs.filter(i => i[k] != null).map(i => (
                <circle key={i.id} cx={X(i[k])} cy={y} r={6} fill={d ? '#d28e05' : '#f2a600'} stroke={d ? 'var(--fc-card)' : 'var(--fc-card)'} strokeWidth={1.5} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'team', id: i.id })}
                  onMouseMove={e => show(e, [`🏆 ${i.name} ${i.year}`, `${label}: ${fmt(i[k])}`])} />
              ))}
              {fits.filter(i => i[k] != null && i.id !== sel?.id).map(i => (
                <circle key={i.id} cx={X(i[k])} cy={y} r={4} fill="none" stroke={colorOf(i.slug)} strokeWidth={2} strokeOpacity={0.45} style={{ cursor: 'pointer' }}
                  onClick={() => setPick(i.slug)} onMouseMove={e => show(e, [`${i.name} ${i.year}${isLive ? ' (now)' : ''}`, `${label}: ${fmt(i[k])}`, ...(isLive ? [] : [resultOf(i)]), 'Click to focus this team'])} />
              ))}
              {sel && sel[k] != null && (
                <g style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'team', id: sel.id })}>
                  <circle cx={X(sel[k])} cy={y} r={8} fill={d ? 'var(--fc-card)' : '#fff'} stroke={colorOf(sel.slug)} strokeWidth={3.5} />
                  <text x={Math.min(W - R - 30, Math.max(L + 30, X(sel[k])))} y={y - 22} textAnchor="middle" fontSize={11} fontWeight={600} fill={text}>{sel.name} {fmt(sel[k])}</text>
                </g>
              )}
            </g>
          )
        })}
      </svg>
      </div>
      <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '11px', color: muted, margin: '6px 0 14px' }}>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: d ? '#d28e05' : '#f2a600', marginRight: 5, verticalAlign: -1 }} />champion</span>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: muted, opacity: 0.35, marginRight: 5, verticalAlign: -1 }} />every other finished team-season</span>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', border: `2px solid ${text}`, marginRight: 5, verticalAlign: -2 }} />{year} teams (bold = the one picked below)</span>
        <span>Shaded = at or past the bar most champions reached</span>
      </div>
      {fits.length > 0 && (
        <>
          <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>{year} teams against the champion bar · pick one to show it above</p>
          <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr 1fr' : 'repeat(5, 1fr)', gap: '6px' }}>
            {fits.map(i => {
              const on = i.id === sel?.id
              return (
                <button key={i.id} onClick={() => setPick(i.slug)} style={{
                  textAlign: 'left', cursor: 'pointer', fontFamily: "'Inter', sans-serif", background: on ? (d ? 'rgba(255,255,255,0.06)' : '#fff') : 'transparent',
                  border: `${on ? 2 : 1}px solid ${on ? colorOf(i.slug) : border}`, padding: on ? '5px 7px' : '6px 8px', fontSize: '11px', color: text,
                }}>
                  <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: colorOf(i.slug), marginRight: 5 }} />{i.name}
                  {!isLive && <div style={{ fontSize: '10px', color: i.champ ? (d ? '#d28e05' : '#b07800') : muted, marginTop: '2px', fontWeight: i.champ ? 600 : 400 }}>{resultOf(i) || '—'}</div>}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '3px' }}>
                    <span style={{ fontSize: '15px' }}>{i.ok} of {metrics.filter(([k]) => i[k] != null).length}</span>
                    <span style={{ display: 'flex', gap: 3 }}>
                      {metrics.map(([k, lab]) => { const v = inside(i, k); return <span key={k} title={lab} style={{ width: 8, height: 8, borderRadius: 2, background: v == null ? (d ? '#555' : '#ccc') : v ? good : bad }} /> })}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </>
      )}
      <p style={{ fontSize: '11px', color: muted, marginTop: '12px', lineHeight: 1.5 }}>
        {allChamps.length} champions so far.{year !== currentYear || !live ? ` Viewing ${year}: its bars come from the other ${champs.length} champions, so ${year}'s own winner doesn't set the bar it's judged by.` : ''} Each row's bar is the line {bars.score?.need ?? Math.ceil(champs.length * DNA_SHARE)} of {champs.length} champions reached; the rest were exceptions (a 6-seed title, a sub-.500 all-play winner). Anything past the bar counts.
        Seed is the playoff seed for finished seasons and the current standings spot for {currentYear}. Floor is the average of a team's three worst regular-season weeks against that week's league average: champions rarely had disaster weeks, and it is the one measure here that still separates teams once power score is known.
        Squares on each card follow the rows top to bottom (green = meets the bar). In finished seasons (bars from all {allChamps.length} champions), {hist.allWon} of the {hist.all} teams that met all five bars won the title, against {hist.restWon} of the {hist.rest} that didn't. With {allChamps.length} champions this is a guide, not a rule.
      </p>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}
