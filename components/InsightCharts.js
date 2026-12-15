'use client'
import { useMemo, useRef, useState } from 'react'
import { useDrill } from './DrillDown'
import { positionBattles, BATTLE_POS, tradeNetwork, scoreRows, seasonChaos } from '../lib/insights'

// Position Battles, Trade Network, Every Score and Season Chaos.
// Each takes the same theme props as the other chart files: d, text, muted, border, effectiveMobile.

const signed = (v, n = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(n)}`
const ordinal = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]) }
const pal = d => ({ good: d ? '#4fbf7a' : '#1f8a4c', bad: d ? '#ef6b5e' : '#c0392b', track: d ? 'rgba(255,255,255,0.07)' : 'rgba(13,33,82,0.08)', gold: d ? '#d28e05' : '#f2a600' })
const label = { fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', marginBottom: '8px' }
const hot = { cursor: 'pointer' }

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
  const w = 280
  return (
    <div style={{
      position: 'absolute', left: Math.max(0, Math.min(tip.x + 14, (box.current?.clientWidth || 600) - w)), top: tip.y + 16, pointerEvents: 'none',
      background: d ? '#2b3242' : '#fff', border: `1px solid ${border}`, padding: '8px 10px', fontSize: '12px', color: text, lineHeight: 1.45, width: w, zIndex: 5,
    }}>
      {tip.lines.map((l, i) => <div key={i} style={{ fontWeight: i === 0 ? 600 : 400 }}>{l}</div>)}
    </div>
  )
}
function Toggle({ value, set, options, d, muted, border }) {
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 12 }}>
      {options.map(([k, l]) => (
        <button key={k} onClick={() => set(k)} style={{
          padding: '5px 10px', fontSize: '11px', cursor: 'pointer', fontFamily: "'Inter', sans-serif",
          background: value === k ? (d ? '#e8e4dc' : '#0d2152') : 'transparent', color: value === k ? (d ? '#141821' : '#fff') : muted, border: `1px solid ${value === k ? 'transparent' : border}`,
        }}>{l}</button>
      ))}
    </div>
  )
}
const Note = ({ muted, children }) => <p style={{ fontSize: '11px', color: muted, marginTop: '12px', lineHeight: 1.5 }}>{children}</p>
const Empty = ({ muted }) => <p style={{ fontSize: '12px', color: muted }}>No games match these filters.</p>
// diverging cell color: green for an edge, red for a deficit
const cellBg = (v, max, d) => {
  const a = Math.min(1, Math.abs(v) / (max || 1)) * 0.75
  return v >= 0 ? `rgba(${d ? '79,191,122' : '31,138,76'},${a})` : `rgba(${d ? '239,107,94' : '192,57,43'},${a})`
}
const gameName = g => (g.type === 'REGULAR' ? `${g.year} wk ${g.period}` : `${g.year} ${g.round || 'playoffs'}`)

// ---- 1. Position battles
export function PositionBattles({ data, keep, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [mode, setMode] = useState('edge')
  const res = useMemo(() => positionBattles(data, keep), [data, keep])
  if (!res.rows.length) return <Empty muted={muted} />
  const val = (r, p) => (mode === 'edge' ? r.avg[p] : r.net[p])
  const rows = [...res.rows].sort((a, b) => BATTLE_POS.reduce((s, p) => s + val(b, p), 0) - BATTLE_POS.reduce((s, p) => s + val(a, p), 0))
  const max = Math.max(...rows.flatMap(r => BATTLE_POS.map(p => Math.abs(val(r, p)))))
  const cell = { padding: effectiveMobile ? '8px 4px' : '9px 8px', fontSize: '12px', textAlign: 'center', fontVariantNumeric: 'tabular-nums', borderBottom: `1px solid ${border}` }
  const tipOf = (r, p) => [
    `${r.mgr} at ${p}`,
    `${signed(r.avg[p])} a game against opponents' ${p} (${signed(r.edge[p], 0)} over ${r.n} games)`,
    `Swung ${r.won[p] || 0} wins and ${r.lost[p] || 0} losses on its own`,
    ...(r.best[p] ? [`Best: ${signed(r.best[p].v)} in ${gameName(r.best[p].g)} vs ${r.best[p].g.opp}`] : []),
    ...(r.worst[p] ? [`Worst: ${signed(r.worst[p].v)} in ${gameName(r.worst[p].g)} vs ${r.worst[p].g.opp}`] : []),
  ]
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <Toggle value={mode} set={setMode} options={[['edge', 'Edge per game'], ['swing', 'Games swung (wins − losses)']]} d={d} muted={muted} border={border} />
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: effectiveMobile ? 520 : 0 }} onMouseLeave={hide}>
          <thead>
            <tr>
              <th style={{ ...cell, textAlign: 'left', fontSize: '10px', letterSpacing: '0.15em', color: muted, fontWeight: 500 }}>MANAGER</th>
              {BATTLE_POS.map(p => <th key={p} style={{ ...cell, fontSize: '10px', letterSpacing: '0.15em', color: muted, fontWeight: 500 }}>{p}</th>)}
              <th style={{ ...cell, fontSize: '10px', letterSpacing: '0.15em', color: muted, fontWeight: 500 }}>GAMES</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.mgr}>
                <td style={{ ...cell, textAlign: 'left', color: text, whiteSpace: 'nowrap', ...hot }} onClick={() => drill.open({ type: 'manager', name: r.mgr })}>
                  <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: colorOf(r.mgr), marginRight: 8 }} />{r.mgr}
                </td>
                {BATTLE_POS.map(p => {
                  const v = val(r, p)
                  return (
                    <td key={p} style={{ ...cell, background: cellBg(v, max, d), color: text }} onMouseMove={e => show(e, tipOf(r, p))}>
                      {mode === 'edge' ? signed(v) : signed(v, 0)}
                    </td>
                  )
                })}
                <td style={{ ...cell, color: muted }}>{r.n}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', gap: effectiveMobile ? 10 : 18, flexWrap: 'wrap', marginTop: 14 }}>
        <span style={{ ...label, color: muted, marginBottom: 0 }}>How often each position swung a game alone:</span>
        {BATTLE_POS.map(p => <span key={p} style={{ fontSize: '12px', color: text }}>{p} <span style={{ color: muted }}>{Math.round(res.swingRate[p] * 100)}%</span></span>)}
      </div>
      <Note muted={muted}>
        Every game split slot by slot: your started points at each position minus your opponent&apos;s (FLEX counts toward the player&apos;s own
        position). A position &ldquo;swung&rdquo; a game when its edge alone was bigger than the final margin, in the winner&apos;s favor. Regular
        season and winners bracket since 2019. Hover a cell for the best and worst games; click a manager for their profile.
      </Note>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 2. Trade network
export function TradeNetwork({ data, drafted, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const all = useMemo(() => tradeNetwork(data, drafted), [data, drafted])
  const years = useMemo(() => [...new Set(all.map(t => t.year))].sort((a, b) => b - a), [all])
  const [year, setYear] = useState('all')
  const [focus, setFocus] = useState(null)
  const trades = all.filter(t => year === 'all' || t.year === Number(year))
  const c = pal(d)
  if (!all.length) return <p style={{ fontSize: '12px', color: muted }}>No trades found in the weekly rosters.</p>

  // managers and pair totals
  const mgrs = {}
  const pairs = {}
  trades.forEach(t => {
    const p = (pairs[`${t.a}|${t.b}`] ||= { a: t.a, b: t.b, n: 0, net: 0, list: [] })
    p.n++; p.net += t.pts[t.a] - t.pts[t.b]; p.list.push(t)
    ;[[t.a, t.b], [t.b, t.a]].forEach(([m, o]) => {
      const x = (mgrs[m] ||= { mgr: m, n: 0, net: 0, w: 0, l: 0, partners: {} })
      const diff = t.pts[m] - t.pts[o]
      x.n++; x.net += diff; if (diff > 0) x.w++; else if (diff < 0) x.l++
      x.partners[o] = (x.partners[o] || 0) + 1
    })
  })
  const names = Object.keys(mgrs).sort()
  const W = 520, H = 520, cx = W / 2, cy = H / 2, R = 190
  const pos = Object.fromEntries(names.map((m, i) => {
    const a = -Math.PI / 2 + (i / names.length) * Math.PI * 2
    return [m, { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a), a }]
  }))
  const maxN = Math.max(...Object.values(pairs).map(p => p.n), 1)
  const maxTrades = Math.max(...Object.values(mgrs).map(m => m.n), 1)
  const pairTip = p => {
    const lead = p.net >= 0 ? p.a : p.b
    return [
      `${p.a} ↔ ${p.b}: ${p.n} trade${p.n === 1 ? '' : 's'}`,
      p.net === 0 ? 'Dead even in started points' : `${lead} +${Math.abs(p.net).toFixed(1)} started points overall`,
      ...p.list.slice(-4).map(t => `${t.year} wk ${t.week}: ${t.a} got ${t.got[t.a].map(x => x.name).join(', ') || '—'} · ${t.b} got ${t.got[t.b].map(x => x.name).join(', ') || '—'}`),
      ...(p.list.length > 4 ? [`…and ${p.list.length - 4} more`] : []),
    ]
  }
  const ranked = Object.values(mgrs).sort((a, b) => b.net - a.net)
  const selectStyle = { background: 'transparent', border: `1px solid ${border}`, color: text, padding: '6px 10px', fontSize: '12px', fontFamily: "'Inter', sans-serif" }
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <select value={year} onChange={e => { setYear(e.target.value); setFocus(null) }} style={{ ...selectStyle, marginBottom: 12 }}>
        <option value="all">All seasons</option>
        {years.map(y => <option key={y} value={y}>{y}</option>)}
      </select>
      {!trades.length ? <p style={{ fontSize: '12px', color: muted }}>No trades that season.</p> : (
        <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1.3fr 1fr', gap: 24, alignItems: 'start' }}>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onMouseLeave={() => { hide(); setFocus(null) }}>
            {Object.values(pairs).sort((a, b) => a.n - b.n).map(p => {
              const A = pos[p.a], B = pos[p.b]
              const on = !focus || focus === p.a || focus === p.b
              const winner = p.net === 0 ? null : p.net > 0 ? p.a : p.b
              // curve bends toward the center so lines don't all cross at one point
              const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2
              const qx = mx + (cx - mx) * 0.55, qy = my + (cy - my) * 0.55
              return (
                <path key={p.a + p.b} d={`M${A.x},${A.y} Q${qx},${qy} ${B.x},${B.y}`} fill="none"
                  stroke={winner ? colorOf(winner) : muted} strokeWidth={1.5 + (p.n / maxN) * 9} strokeOpacity={on ? 0.75 : 0.08} strokeLinecap="round"
                  style={hot} onMouseMove={e => show(e, pairTip(p))} />
              )
            })}
            {names.map(m => {
              const P = pos[m], x = mgrs[m]
              const r = 7 + (x.n / maxTrades) * 11
              const out = 1.22
              const lx = cx + (P.x - cx) * out, ly = cy + (P.y - cy) * out
              const anchor = Math.abs(lx - cx) < 20 ? 'middle' : lx > cx ? 'start' : 'end'
              return (
                <g key={m} style={hot} opacity={!focus || focus === m || pairs[[m, focus].sort().join('|')] ? 1 : 0.25}
                  onMouseEnter={() => setFocus(m)}
                  onMouseMove={e => show(e, [`${m}: ${x.n} trade${x.n === 1 ? '' : 's'}`, `${x.w}-${x.l} in trades won/lost, ${signed(x.net)} started points`, `Partners: ${Object.entries(x.partners).sort((a, b) => b[1] - a[1]).map(([o, n]) => `${o} ${n}`).join(', ')}`])}
                  onClick={() => drill.open({ type: 'manager', name: m })}>
                  <circle cx={P.x} cy={P.y} r={r} fill={colorOf(m)} stroke={d ? 'var(--fc-card)' : 'var(--fc-card)'} strokeWidth={2} />
                  <text x={lx} y={ly + 4} textAnchor={anchor} fontSize={12} fill={text}>{m}</text>
                </g>
              )
            })}
          </svg>
          <div>
            <p style={{ ...label, color: muted }}>Trade record · started points won</p>
            {ranked.map(x => (
              <div key={x.mgr} onClick={() => drill.open({ type: 'manager', name: x.mgr })} onMouseEnter={() => setFocus(x.mgr)} onMouseLeave={() => setFocus(null)}
                style={{ ...hot, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: '12px', color: text, padding: '5px 0', borderBottom: `1px solid ${border}` }}>
                <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: colorOf(x.mgr), marginRight: 8 }} />{x.mgr}</span>
                <span style={{ color: muted, fontVariantNumeric: 'tabular-nums' }}>{x.n} · {x.w}-{x.l} · <span style={{ color: x.net > 0 ? c.good : x.net < 0 ? c.bad : muted }}>{signed(x.net)}</span></span>
              </div>
            ))}
            <p style={{ fontSize: '11px', color: muted, marginTop: 10 }}>{trades.length} trade{trades.length === 1 ? '' : 's'} · trades · won-lost · net started points</p>
          </div>
        </div>
      )}
      <Note muted={muted}>
        Lines join managers who traded; thicker = more trades between them, colored by whoever came out ahead in started points. A side
        gets credit for what the players it received went on to start for it that season. Trades are read from the week-by-week rosters
        (a player who moved from one team to another the same week another player went the other way), so they start in 2019. Hover a
        manager to isolate their trades, hover a line for the deals.
      </Note>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 3. Every score
const jitter = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x) - 0.5 }
export function EveryScore({ weeks, managers, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [mode, setMode] = useState('vs')
  const years = useMemo(() => [...new Set(weeks.map(w => w.year))].sort((a, b) => a - b), [weeks])
  const [from, setFrom] = useState('all')
  const slugs = managers.map(([s]) => s)
  const rows = useMemo(
    () => scoreRows(weeks.filter(w => from === 'all' || w.year >= Number(from)), slugs).sort((a, b) => b[mode].med - a[mode].med),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [weeks, slugs.join(','), mode, from])
  const c = pal(d)
  if (!rows.length) return <p style={{ fontSize: '12px', color: muted }}>Pick at least one manager above.</p>
  const key = mode
  const vals = rows.flatMap(r => r.games.map(g => g[key]))
  const lo = Math.min(...vals), hi = Math.max(...vals)
  const pad = (hi - lo) * 0.03
  const W = 760, L = effectiveMobile ? 70 : 90, R = 16, T = 10, B = 30, rowH = effectiveMobile ? 34 : 40
  const H = T + B + rows.length * rowH
  const X = v => L + (v - (lo - pad)) / (hi - lo + 2 * pad) * (W - L - R)
  const step = mode === 'vs' ? 25 : (hi - lo > 150 ? 50 : 25)
  const ticks = []
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v)
  const fmtV = v => (mode === 'vs' ? `${v > 0 ? '+' : ''}${Math.round(v)}%` : Math.round(v))
  const selectStyle = { background: 'transparent', border: `1px solid ${border}`, color: text, padding: '5px 10px', fontSize: '11px', fontFamily: "'Inter', sans-serif" }
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <Toggle value={mode} set={setMode} options={[['vs', 'Vs. league average that week'], ['s', 'Raw points']]} d={d} muted={muted} border={border} />
        <select value={from} onChange={e => setFrom(e.target.value)} style={selectStyle}>
          <option value="all">All seasons</option>
          {years.map(y => <option key={y} value={y}>{y} on</option>)}
        </select>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', minWidth: effectiveMobile ? 600 : 0, display: 'block' }} onMouseLeave={hide}>
          {ticks.map(v => (
            <g key={v}>
              <line x1={X(v)} x2={X(v)} y1={T} y2={H - B} stroke={text} strokeOpacity={mode === 'vs' && v === 0 ? 0.35 : 0.07} strokeDasharray={mode === 'vs' && v === 0 ? '4 3' : undefined} />
              <text x={X(v)} y={H - B + 14} textAnchor="middle" fontSize={10} fill={muted}>{fmtV(v)}</text>
            </g>
          ))}
          <text x={(L + W - R) / 2} y={H - 3} textAnchor="middle" fontSize={10} fill={muted}>{mode === 'vs' ? 'score vs. that week’s league average' : 'points scored'}</text>
          {rows.map((r, i) => {
            const y0 = T + i * rowH + rowH / 2
            const q = r[key]
            return (
              <g key={r.slug}>
                <rect x={X(q.lo)} y={y0 - rowH * 0.32} width={Math.max(1, X(q.hi) - X(q.lo))} height={rowH * 0.64} fill={colorOf(r.slug)} fillOpacity={0.12} />
                {r.games.map(g => (
                  <circle key={`${g.year}-${g.week}`} cx={X(g[key])} cy={y0 + jitter(g.year, g.week) * rowH * 0.6} r={effectiveMobile ? 2.4 : 2.8}
                    fill={g.win ? colorOf(r.slug) : 'none'} stroke={colorOf(r.slug)} strokeWidth={1.1} fillOpacity={0.8} style={hot}
                    onMouseMove={e => show(e, [`${r.mgr} · ${g.year} week ${g.week}`, `${g.s.toFixed(1)} – ${g.o.toFixed(1)} ${g.win ? 'win' : 'loss'}`, `${signed(g.vs, 0)}% vs. league average · ${ordinal(g.rank)} of ${g.n} that week`])}
                    onClick={() => drill.open({ type: 'game', tid: g.tid, week: g.week, playoff: false })} />
                ))}
                <line x1={X(q.med)} x2={X(q.med)} y1={y0 - rowH * 0.36} y2={y0 + rowH * 0.36} stroke={text} strokeWidth={2} />
                <text x={L - 8} y={y0 + 4} textAnchor="end" fontSize={11} fill={text} style={hot} onClick={() => drill.open({ type: 'manager', slug: r.slug })}>{r.mgr}</text>
              </g>
            )
          })}
        </svg>
      </div>
      <Note muted={muted}>
        Every regular-season score, one dot per game: filled = win, hollow = loss. The shaded band is the middle half of their scores and the
        dark tick is their median, sorted best first. Hollow dots far right are the unlucky losses; filled dots far left are the lucky wins.
        Against the weekly league average, seasons with different scoring compare fairly. Click a dot for the game.
      </Note>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 4. Season chaos index
const CHAOS_PARTS = [
  ['leadChanges', 'Lead changes', r => `${r.leadChanges}`],
  ['upsetRate', 'Upset rate', r => `${Math.round(r.upsetRate * 100)}%`],
  ['winSpread', 'Parity', r => `${(r.winSpread * 100).toFixed(0)}% spread`],
  ['settledFrac', 'Field set', r => `wk ${r.settled} of ${r.weeks}`],
  ['churn', 'Rank churn', r => `${r.churn.toFixed(2)} / wk`],
]
export function SeasonChaos({ weeks, teams, currentYear, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [sort, setSort] = useState('score')
  const rows = useMemo(() => seasonChaos(weeks, teams, currentYear), [weeks, teams, currentYear])
  const c = pal(d)
  if (rows.length < 2) return <p style={{ fontSize: '12px', color: muted }}>Not enough seasons yet.</p>
  const list = [...rows].sort((a, b) => (sort === 'score' ? b.score - a.score : b.year - a.year))
  const cell = { padding: effectiveMobile ? '8px 5px' : '9px 10px', fontSize: '12px', borderBottom: `1px solid ${border}`, textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }
  const tipOf = r => [
    `${r.year}${r.live ? ' (so far)' : ''} · chaos ${Math.round(r.score)}`,
    ...CHAOS_PARTS.map(([k, l, f]) => `${l}: ${f(r)} (${signed(r.z[k])} vs. typical)`),
    ...(r.champ ? [`Champion: ${r.champ}`] : []),
  ]
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <Toggle value={sort} set={setSort} options={[['score', 'Most chaotic first'], ['year', 'By year']]} d={d} muted={muted} border={border} />
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: effectiveMobile ? 620 : 0 }} onMouseLeave={hide}>
          <thead>
            <tr>
              {['Season', 'Chaos', ...CHAOS_PARTS.map(p => p[1]), 'Champion'].map((h, i) => (
                <th key={h} style={{ ...cell, textAlign: i === 0 ? 'left' : i === 1 ? 'left' : i === CHAOS_PARTS.length + 2 ? 'left' : 'right', fontSize: '10px', letterSpacing: '0.12em', textTransform: 'uppercase', color: muted, fontWeight: 500 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map(r => (
              <tr key={r.year} style={hot} onClick={() => drill.open({ type: 'season', year: r.year })} onMouseMove={e => show(e, tipOf(r))}>
                <td style={{ ...cell, textAlign: 'left', color: text, fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>{r.year}{r.live ? <span style={{ fontSize: '10px', color: muted, fontFamily: "'Inter', sans-serif" }}> so far</span> : ''}</td>
                <td style={{ ...cell, textAlign: 'left', width: effectiveMobile ? 120 : 220 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1, height: 10, background: c.track, position: 'relative' }}>
                      <div style={{ position: 'absolute', left: '50%', top: -3, bottom: -3, width: 1, background: muted, opacity: 0.6 }} />
                      <div style={{ width: `${r.score}%`, height: '100%', background: r.score >= 50 ? c.gold : muted, opacity: r.score >= 50 ? 0.9 : 0.5 }} />
                    </div>
                    <span style={{ color: text, fontWeight: 600, minWidth: 22 }}>{Math.round(r.score)}</span>
                  </div>
                </td>
                {CHAOS_PARTS.map(([k, , f]) => (
                  <td key={k} style={{ ...cell, color: r.z[k] > 0.5 ? c.gold : r.z[k] < -0.5 ? muted : text }}>{f(r)}</td>
                ))}
                <td style={{ ...cell, textAlign: 'left', color: muted }}>{r.champ || (r.live ? 'in progress' : '—')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Note muted={muted}>
        One score per regular season, 50 = typical for this league. It averages five measures, each compared with every other season:
        how many times first place changed hands, how often the team with the lower points per game so far won, how tight the final
        win percentages were, how late the eventual playoff field locked in, and how many places teams moved each week. Gold = more
        chaotic than usual on that measure. Click a season for its breakdown.
      </Note>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}
