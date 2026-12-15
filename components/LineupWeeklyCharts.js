'use client'
import { useMemo, useRef, useState } from 'react'
import { useDrill } from './DrillDown'
import { lineupEfficiency, startSit, projectionLuck, nemesis, playoffMoments, boomBust, mostOutOf, pickups, streaming } from '../lib/lineupWeekly'

// Charts built from the week-by-week ESPN lineups (2019 on).
// Every component takes { data, colorOf (by manager name), d, text, muted, border, effectiveMobile }.

const fmt = (v, n = 1) => { const t = Math.abs(v).toFixed(n); return Number(t) === 0 ? t : (v > 0 ? '+' : '-') + t }
const POS = ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST']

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
  const w = 260
  return (
    <div style={{
      position: 'absolute', left: Math.max(0, Math.min(tip.x + 14, (box.current?.clientWidth || 600) - w)), top: tip.y + 16, pointerEvents: 'none',
      background: d ? '#2b3242' : '#fff', border: `1px solid ${border}`, padding: '8px 10px', fontSize: '12px', color: text, lineHeight: 1.45, width: w, zIndex: 5,
    }}>
      {tip.lines.map((l, i) => <div key={i} style={{ fontWeight: i === 0 ? 600 : 400 }}>{l}</div>)}
    </div>
  )
}
const pal = d => ({ good: d ? '#4fbf7a' : '#1f8a4c', bad: d ? '#ef6b5e' : '#c0392b', track: d ? 'rgba(255,255,255,0.07)' : 'rgba(13,33,82,0.08)', gold: d ? '#d28e05' : '#f2a600' })
const label = { fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', marginBottom: '8px' }
// drill targets
const lwg = (g, wk) => ({ type: 'lwgame', year: g.year, mgr: g.mgr, period: g.period, playoff: g.type !== 'REGULAR', weeks: [...(wk != null ? [wk] : []), ...g.weeks.map(w => w.week)] })
const mgrV = m => ({ type: 'manager', name: m })
const plV = (name, pos) => ({ type: 'player', name, pos })
const hot = { cursor: 'pointer' }
const gameName = g => (g.type === 'REGULAR' ? `${g.year} wk ${g.period}` : `${g.year} ${g.round || 'playoffs'}`)
function Toggle({ value, set, options, d, text, muted, border }) {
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
const Empty = ({ muted }) => <p style={{ fontSize: '12px', color: muted }}>No games match these filters.</p>
const Note = ({ muted, children }) => <p style={{ fontSize: '11px', color: muted, marginTop: '12px', lineHeight: 1.5 }}>{children}</p>

// Diverging bar inside a fixed-width cell. v in data units, max = |v| at the cell edge.
function DivBar({ v, max, d }) {
  const c = pal(d), w = Math.min(50, Math.abs(v) / max * 50)
  return (
    <div style={{ position: 'relative', height: 12, background: c.track, borderRadius: 2 }}>
      <div style={{ position: 'absolute', left: '50%', top: -3, bottom: -3, width: 1, background: d ? '#888' : '#555', opacity: 0.5 }} />
      <div style={{ position: 'absolute', top: 0, bottom: 0, ...(v >= 0 ? { left: '50%', borderRadius: '0 4px 4px 0' } : { right: '50%', borderRadius: '4px 0 0 4px' }), width: `${w}%`, background: v >= 0 ? c.good : c.bad }} />
    </div>
  )
}

// Greedy label placement: try right, left, above, below the dot; drop a label that fits nowhere.
function placeLabels(items, right) {
  const boxes = [], out = []
  items.forEach(it => {
    const w = it.text.length * 5.4, h = 11
    const tries = [
      { lx: it.x + 7, ly: it.y + 3, anchor: 'start', bx: it.x + 7 },
      { lx: it.x - 7, ly: it.y + 3, anchor: 'end', bx: it.x - 7 - w },
      { lx: it.x, ly: it.y - 8, anchor: 'middle', bx: it.x - w / 2 },
      { lx: it.x, ly: it.y + 15, anchor: 'middle', bx: it.x - w / 2 },
    ]
    const ok = tries.find(t => t.bx >= 0 && t.bx + w <= right && !boxes.some(b => t.bx < b.x + b.w && t.bx + w > b.x && t.ly - h + 2 < b.y + 2 && t.ly + 2 > b.y - h + 2))
    if (ok) { boxes.push({ x: ok.bx, y: ok.ly, w }); out.push({ ...it, ...ok }) }
  })
  return out
}

// ---- 1. Points left on the bench
export function BenchPoints({ data, keep, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const res = useMemo(() => lineupEfficiency(data, keep), [data, keep])
  if (!res.rows.length) return <Empty muted={muted} />
  const max = Math.max(...res.rows.map(r => r.leftPerWk))
  const c = pal(d)
  const cols = effectiveMobile ? '92px 1fr 48px 42px' : '110px 1fr 56px 90px'
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1.25fr 1fr', gap: '28px' }}>
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 8, ...label, color: muted }}>
            <span>Manager</span><span>Bench pts left / week</span><span style={{ textAlign: 'right' }}>Lineup</span><span style={{ textAlign: 'right' }}>{effectiveMobile ? 'Fix' : 'Fixable losses'}</span>
          </div>
          {res.rows.map(r => (
            <div key={r.mgr} style={{ display: 'grid', gridTemplateColumns: cols, gap: 8, alignItems: 'center', padding: '4px 0', cursor: 'pointer' }} onClick={() => drill.open(mgrV(r.mgr))}
              onMouseMove={e => show(e, [r.mgr, `${r.eff.toFixed(1)}% of the best possible lineup, ${r.weeks} weeks`, `${r.leftPerWk.toFixed(1)} points a week left on the bench`, `${r.couldWin.length} of ${r.losses} losses: the best lineup would have won`, `${r.swapWins.length} of them: one swap would have done it`])} onMouseLeave={hide}>
              <span style={{ fontSize: '12px', color: text }}>{r.mgr}</span>
              <div style={{ height: 12, background: c.track, borderRadius: 2 }}>
                <div style={{ width: `${r.leftPerWk / max * 100}%`, height: '100%', background: colorOf(r.mgr), borderRadius: '0 4px 4px 0' }} />
              </div>
              <span style={{ fontSize: '12px', color: text, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.eff.toFixed(1)}%</span>
              <span style={{ fontSize: '12px', color: text, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.swapWins.length} <span style={{ color: muted }}>/ {r.losses}</span></span>
            </div>
          ))}
          <Note muted={muted}>Lineup = points scored as a share of the best lineup the roster allowed that week (league: {res.lg.toFixed(1)}%). Fixable losses = losses where swapping one bench player for one starter in his slot would have won.</Note>
        </div>
        <div>
          <p style={{ ...label, color: muted }}>One swap from a win</p>
          {res.regrets.slice(0, 8).map(x => (
            <div key={x.g.id} onClick={() => drill.open(lwg(x.g, x.swap.week))} style={{ padding: '7px 0', borderBottom: `1px solid ${border}`, fontSize: '12px', color: text, lineHeight: 1.45, cursor: 'pointer' }}>
              <div><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: colorOf(x.g.mgr), marginRight: 6 }} /><b>{x.g.mgr}</b> <span style={{ color: muted }}>{gameName(x.g)}{x.g.opp ? ` vs ${x.g.opp}` : ''} · lost {x.g.total.toFixed(1)}–{x.g.oppTotal.toFixed(1)}</span></div>
              <div style={{ color: muted }}>Benched <span style={{ color: c.good }}>{x.swap.in.name} ({x.swap.in.pts.toFixed(1)})</span>, started <span style={{ color: c.bad }}>{x.swap.out.name} ({x.swap.out.pts.toFixed(1)})</span></div>
            </div>
          ))}
          <Note muted={muted}>Sorted by how much the swap would have won by.</Note>
        </div>
      </div>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 2. Start / sit skill
export function StartSit({ data, keep, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const rows = useMemo(() => startSit(data, keep), [data, keep])
  if (!rows.length) return <Empty muted={muted} />
  const max = Math.max(1, ...rows.map(r => Math.abs(r.gainPerWk)))
  const calls = rows.reduce((a, r) => a + r.calls, 0), right = rows.reduce((a, r) => a + r.right, 0)
  const cols = effectiveMobile ? '104px 1fr 50px' : '120px 1fr 70px 80px'
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 8, ...label, color: muted }}>
        <span>Manager</span><span style={{ textAlign: 'center' }}>Points / week vs. ESPN autopilot</span><span style={{ textAlign: 'right' }}>Pts / wk</span>{!effectiveMobile && <span style={{ textAlign: 'right' }}>Calls right</span>}
      </div>
      {rows.map(r => (
        <div key={r.mgr} style={{ display: 'grid', gridTemplateColumns: cols, gap: 8, alignItems: 'center', padding: '4px 0', cursor: 'pointer' }} onClick={() => drill.open(mgrV(r.mgr))} onMouseLeave={hide}
          onMouseMove={e => show(e, [
            r.mgr, `${fmt(r.gainPerWk, 2)} pts a week vs. starting ESPN's projected best lineup (${r.weeks} weeks)`,
            `${r.pct.toFixed(1)}% of ${r.calls.toLocaleString()} start/sit calls right`,
            r.worst ? `Worst: started ${r.worst.s.name} (${r.worst.s.pts.toFixed(1)}) over ${r.worst.b.name} (${r.worst.b.pts.toFixed(1)}), ${r.worst.g.year} wk ${r.worst.week}` : '',
            r.best ? `Best: started ${r.best.s.name} (${r.best.s.pts.toFixed(1)}) over projected-higher ${r.best.b.name} (${r.best.b.pts.toFixed(1)}), ${r.best.g.year} wk ${r.best.week}` : '',
          ].filter(Boolean))}>
          <span style={{ fontSize: '12px', color: text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: colorOf(r.mgr), marginRight: 6 }} />{r.mgr}</span>
          <DivBar v={r.gainPerWk} max={max} d={d} />
          <span style={{ fontSize: '12px', color: text, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmt(r.gainPerWk, 2)}</span>
          {!effectiveMobile && <span style={{ fontSize: '12px', color: text, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.pct.toFixed(1)}%</span>}
        </div>
      ))}
      <Note muted={muted}>
        Autopilot = the lineup ESPN&apos;s own projections would have set from the same roster each week. Right of center: your lineups beat it. Calls right = every time a starter and a healthy bench player who could have taken his slot both played, how often the starter scored at least as much (league: {(right / calls * 100).toFixed(1)}%). Regular season and winners bracket. Hover a row for the best and worst call.
      </Note>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 3. Luck vs. projections
export function ProjectionLuck({ data, keep, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const { rows, sigma } = useMemo(() => projectionLuck(data, keep), [data, keep])
  if (!rows.length) return <Empty muted={muted} />
  const max = Math.max(2, ...rows.map(r => Math.abs(r.net)))
  const cols = effectiveMobile ? '104px 1fr 44px' : '120px 1fr 60px 92px 92px 64px'
  const list = (arr, k) => arr.sort((a, b) => k * (a.p - b.p)).slice(0, 4).map(x => `${x.g.year} wk ${x.week}: ${x.score.toFixed(1)}–${x.oppScore.toFixed(1)} vs ${x.g.opp} (${Math.round(x.p * 100)}% to win)`)
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 8, ...label, color: muted }}>
        <span>Manager</span><span style={{ textAlign: 'center' }}>Wins vs. projected odds</span><span style={{ textAlign: 'right' }}>Net</span>
        {!effectiveMobile && <><span style={{ textAlign: 'right' }}>Your team</span><span style={{ textAlign: 'right' }}>Opponents</span><span style={{ textAlign: 'right' }}>W / L</span></>}
      </div>
      {rows.map(r => (
        <div key={r.mgr} style={{ display: 'grid', gridTemplateColumns: cols, gap: 8, alignItems: 'center', padding: '4px 0', cursor: 'pointer' }} onClick={() => drill.open(mgrV(r.mgr))} onMouseLeave={hide}
          onMouseMove={e => show(e, [
            r.mgr, `${r.w} wins in ${r.n} games; projections gave ${r.xw.toFixed(1)}`,
            `Your starters vs. projection: ${fmt(r.own)} pts/wk`, `Opponents vs. projection against you: ${fmt(r.opp)} pts/wk`,
            `Won as a big underdog: ${r.dogWins.length}`, ...list(r.dogWins, 1), `Lost as a big favorite: ${r.favLosses.length}`, ...list(r.favLosses, -1),
          ])}>
          <span style={{ fontSize: '12px', color: text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: colorOf(r.mgr), marginRight: 6 }} />{r.mgr}</span>
          <DivBar v={r.net} max={max} d={d} />
          <span style={{ fontSize: '12px', color: text, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmt(r.net)}</span>
          {!effectiveMobile && <>
            <span style={{ fontSize: '12px', color: text, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmt(r.own)}</span>
            <span style={{ fontSize: '12px', color: text, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmt(r.opp)}</span>
            <span style={{ fontSize: '12px', color: text, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.dogWins.length} / {r.favLosses.length}</span>
          </>}
        </div>
      ))}
      <Note muted={muted}>
        Each game&apos;s win odds come from the two starting lineups&apos; ESPN projections; real margins land within about ±{sigma.toFixed(0)} points of the projected margin two times in three. Net = actual wins minus the odds added up.
        {!effectiveMobile && ' Your team / Opponents = points per week above or below projection (a negative Opponents number means opponents underperformed against you). W / L = wins with under 35% odds, losses with over 65%.'} Regular season only. Hover a row for the games.
      </Note>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 4. Nemesis players
export function Nemesis({ data, keep, victim, managers, f, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [own, setOwn] = useState(managers[0])
  const who = victim || own
  const rows = useMemo(() => nemesis(data, keep, who), [data, keep, who])
  const q = f.q.trim().toLowerCase()
  const shown = rows.filter(r => !q || r.name.toLowerCase().includes(q)).slice(0, 12)
  const max = Math.max(1, ...shown.map(r => r.pts))
  const c = pal(d)
  const singles = useMemo(() => {
    const out = []
    data.games.filter(g => g.opp === who && keep(g) && g.type !== 'LOSERS_CONSOLATION_LADDER').forEach(g => g.weeks.forEach(w => w.players.forEach(p => { if (p.start) out.push({ p, g, week: w.week }) })))
    return out.sort((a, b) => b.p.pts - a.p.pts).slice(0, 6)
  }, [data, keep, who])
  return (
    <div ref={box} style={{ position: 'relative' }}>
      {!victim && (
        <select value={own} onChange={e => setOwn(e.target.value)} style={{ background: 'transparent', border: `1px solid ${border}`, color: text, padding: '6px 10px', fontSize: '12px', marginBottom: 12 }}>
          {managers.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1.4fr 1fr', gap: '28px' }}>
        <div>
          <p style={{ ...label, color: muted }}>Most points scored against {who}</p>
          {!shown.length && <Empty muted={muted} />}
          {shown.map(r => {
            const main = Object.entries(r.owners).sort((a, b) => b[1] - a[1])[0][0]
            return (
              <div key={r.name + r.pos} onClick={() => drill.open(plV(r.name, r.pos))} style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '110px 1fr 40px' : '150px 1fr 48px 70px', gap: 8, alignItems: 'center', padding: '4px 0', cursor: 'pointer' }} onMouseLeave={hide}
                onMouseMove={e => show(e, [`${r.name} (${r.pos})`, `${r.pts.toFixed(1)} points in ${r.n} starts against ${who}`, `${r.avg.toFixed(1)} a game vs. ${r.usual.toFixed(1)} in all his starts (${fmt(r.lift)})`, `Started against ${who} by: ${Object.entries(r.owners).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} ${n}`).join(', ')}`, `Best: ${r.best.pts.toFixed(1)}, ${r.best.year} wk ${r.best.week} (${r.best.mgr})`])}>
                <span style={{ fontSize: '12px', color: text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name} <span style={{ color: muted }}>{r.pos}</span></span>
                <div style={{ height: 12, background: c.track, borderRadius: 2 }}><div style={{ width: `${r.pts / max * 100}%`, height: '100%', background: colorOf(main), borderRadius: '0 4px 4px 0' }} /></div>
                <span style={{ fontSize: '12px', color: text, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.pts.toFixed(0)}</span>
                {!effectiveMobile && <span style={{ fontSize: '11px', color: r.lift >= 0 ? c.good : c.bad, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmt(r.lift)}/g</span>}
              </div>
            )
          })}
          <Note muted={muted}>Bar color = the manager who started him against {who} most. Right column = points per game against {who} vs. his usual (green = he played better against {who}).</Note>
        </div>
        <div>
          <p style={{ ...label, color: muted }}>Biggest single games against {who}</p>
          {singles.map((x, i) => (
            <div key={i} onClick={() => drill.open(lwg(x.g, x.week))} style={{ padding: '6px 0', borderBottom: `1px solid ${border}`, fontSize: '12px', color: text, cursor: 'pointer' }}>
              <b>{x.p.name}</b> <span style={{ fontVariantNumeric: 'tabular-nums' }}>{x.p.pts.toFixed(1)}</span>
              <div style={{ color: muted }}>{x.g.mgr} · {x.g.type === 'REGULAR' ? `${x.g.year} wk ${x.week}` : `${x.g.year} ${x.g.round || 'consolation'}`} · {x.g.result === 1 ? `${who} won` : `${who} lost`}</div>
            </div>
          ))}
        </div>
      </div>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 5. Playoff heroes and costly benchings
export function PlayoffMoments({ data, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const res = useMemo(() => playoffMoments(data, () => true), [data])
  const c = pal(d)
  const dot = m => <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: colorOf(m), marginRight: 6 }} />
  const wl = r => (r === 1 ? <span style={{ color: c.good }}>won</span> : r === 0 ? <span style={{ color: c.bad }}>lost</span> : 'tied')
  return (
    <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1fr 1fr', gap: '28px' }}>
      <div>
        <p style={{ ...label, color: muted }}>Biggest playoff games</p>
        {res.heroes.slice(0, 10).map((h, i) => (
          <div key={i} onClick={() => drill.open(lwg(h.g))} style={{ ...hot, display: 'grid', gridTemplateColumns: '22px 1fr 48px', gap: 6, padding: '6px 0', borderBottom: `1px solid ${border}`, fontSize: '12px', color: text, alignItems: 'baseline' }}>
            <span style={{ color: muted }}>{i + 1}</span>
            <div>
              <b>{h.p.name}</b> <span style={{ color: muted }}>{h.p.pos}</span>
              <div style={{ color: muted }}>{dot(h.g.mgr)}{h.g.mgr} · {h.g.year} {h.g.round}{h.part ? ` (${h.part})` : ''} vs {h.g.opp} · {wl(h.g.result)}{h.g.round === 'Final' && h.g.result === 1 ? ' 🏆' : ''}</div>
            </div>
            <span style={{ textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{h.p.pts.toFixed(1)}</span>
          </div>
        ))}
      </div>
      <div>
        <p style={{ ...label, color: muted }}>The bench that cost them</p>
        {res.benchings.map((b, i) => (
          <div key={i} onClick={() => drill.open(lwg(b.g))} style={{ ...hot, padding: '7px 0', borderBottom: `1px solid ${border}`, fontSize: '12px', color: text, lineHeight: 1.45 }}>
            <div>{dot(b.g.mgr)}<b>{b.g.mgr}</b> <span style={{ color: muted }}>{b.g.year} {b.g.round} vs {b.g.opp} · lost {b.g.total.toFixed(1)}–{b.g.oppTotal.toFixed(1)}</span>{b.g.round === 'Final' ? <span style={{ color: c.bad }}> · cost the title</span> : ''}</div>
            <div style={{ color: muted }}>Benched <span style={{ color: c.good }}>{b.swap.in.name} ({b.swap.in.pts.toFixed(1)})</span>, started <span style={{ color: c.bad }}>{b.swap.out.name} ({b.swap.out.pts.toFixed(1)})</span>{b.g.weeks.length > 1 ? `, wk ${b.week}` : ''}</div>
          </div>
        ))}
        {!res.benchings.length && <Empty muted={muted} />}
        <Note muted={muted}>Winners-bracket losses where one bench-for-starter swap would have won. 2019–20 playoff rounds were two weeks long.</Note>
      </div>
    </div>
  )
}

// ---- 6. Boom or bust
export function BoomBust({ data, keep, f, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [pos, setPos] = useState('RB')
  const all = useMemo(() => boomBust(data, keep), [data, keep])
  const q = f.q.trim().toLowerCase()
  const pts = all.filter(p => p.pos === pos)
  const hit = p => !q || p.name.toLowerCase().includes(q)
  const c = pal(d)
  if (!pts.length) return <><Toggle value={pos} set={setPos} options={POS.map(p => [p, p])} d={d} text={text} muted={muted} border={border} /><Empty muted={muted} /></>
  const W = 640, H = 340, L = 40, R = 14, T = 14, B = 38
  const xMax = Math.max(...pts.map(p => p.avg)) * 1.06, yMax = Math.max(...pts.map(p => p.sd)) * 1.08
  const xMin = Math.min(...pts.map(p => p.avg)) * 0.9
  const X = v => L + (v - xMin) / (xMax - xMin) * (W - L - R), Y = v => T + (1 - v / yMax) * (H - T - B)
  const cvs = pts.map(p => p.sd / p.avg).sort((a, b) => a - b), cv = cvs[Math.floor(cvs.length / 2)]
  const medAvg = pts.map(p => p.avg).sort((a, b) => a - b)[Math.floor(pts.length / 2)]
  const good = pts.filter(p => p.avg >= medAvg)
  const steady = good.slice().sort((a, b) => a.sd / a.avg - b.sd / b.avg).slice(0, 5)
  const wild = good.slice().sort((a, b) => b.sd / b.avg - a.sd / a.avg).slice(0, 5)
  const named = new Set([...steady, ...wild].map(p => p.name).concat(pts.slice().sort((a, b) => b.avg - a.avg).slice(0, 3).map(p => p.name)))
  const ticks = n => { const s = n / 4, m = 10 ** Math.floor(Math.log10(s)), st = [1, 2, 5, 10].map(k => k * m).find(k => k >= s); return Array.from({ length: Math.floor(n / st) + 1 }, (_, i) => i * st) }
  const tipOf = p => [`${p.name} (${p.pos})`, `${p.avg.toFixed(1)} a start, std dev ${p.sd.toFixed(1)} over ${p.n} starts`, `Typical range: ${p.floor.toFixed(1)} to ${p.ceil.toFixed(1)} (20th–80th percentile)`, `Started by: ${Object.entries(p.mgrs).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} ${n}`).join(', ')}`]
  const listRow = p => (
    <div key={p.name} onClick={() => drill.open(plV(p.name, p.pos))} style={{ ...hot, display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: text, padding: '3px 0' }}>
      <span>{p.name}</span><span style={{ color: muted, fontVariantNumeric: 'tabular-nums' }}>{p.floor.toFixed(0)}–{p.ceil.toFixed(0)}</span>
    </div>
  )
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <Toggle value={pos} set={setPos} options={POS.map(p => [p, p])} d={d} text={text} muted={muted} border={border} />
      <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1.7fr 1fr', gap: '24px' }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onMouseLeave={hide}>
          {ticks(yMax).map(v => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={text} strokeOpacity={0.08} /><text x={L - 6} y={Y(v) + 3} textAnchor="end" fontSize={10} fill={muted}>{v}</text></g>)}
          {ticks(xMax).filter(v => v >= xMin).map(v => <g key={v}><line x1={X(v)} x2={X(v)} y1={T} y2={H - B} stroke={text} strokeOpacity={0.08} /><text x={X(v)} y={H - B + 14} textAnchor="middle" fontSize={10} fill={muted}>{v}</text></g>)}
          <line x1={X(xMin)} y1={Y(xMin * cv)} x2={X(xMax)} y2={Y(Math.min(yMax, xMax * cv))} stroke={text} strokeOpacity={0.35} strokeDasharray="5 4" />
          <text x={W - R - 4} y={Y(Math.min(yMax, xMax * cv)) - 6} textAnchor="end" fontSize={10} fill={muted}>typical swing for his average</text>
          <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fontSize={10} fill={muted}>points per start</text>
          <text x={11} y={(T + H - B) / 2} textAnchor="middle" fontSize={10} fill={muted} transform={`rotate(-90 11 ${(T + H - B) / 2})`}>week-to-week swing (std dev)</text>
          {pts.map(p => (
            <circle key={p.name} cx={X(p.avg)} cy={Y(p.sd)} r={hit(p) ? 5 : 3.5} fill={colorOf(p.mgr)} fillOpacity={hit(p) ? 0.9 : 0.2} stroke={d ? 'var(--fc-card)' : 'var(--fc-card)'} strokeWidth={1.5} style={hot} onClick={() => drill.open(plV(p.name, p.pos))} onMouseMove={e => show(e, tipOf(p))} />
          ))}
          {placeLabels(pts.filter(p => (q && hit(p)) || (!q && named.has(p.name))).map(p => ({ key: p.name, x: X(p.avg), y: Y(p.sd), text: p.name })), W - R).map(l => (
            <text key={'l' + l.key} x={l.lx} y={l.ly} textAnchor={l.anchor} fontSize={10} fill={text} style={{ pointerEvents: 'none' }}>{l.text}</text>
          ))}
        </svg>
        <div>
          <p style={{ ...label, color: c.good }}>Steadiest (above-median scorers)</p>
          {steady.map(listRow)}
          <p style={{ ...label, color: c.bad, marginTop: 16 }}>Boom or bust</p>
          {wild.map(listRow)}
          <Note muted={muted}>Range = 20th to 80th percentile of his started weeks.</Note>
        </div>
      </div>
      <Note muted={muted}>Each dot is a player with 8+ starts in this league since 2019, colored by the manager who started him most. Above the dashed line = swingier than usual for his scoring level; below = steadier. Regular season and winners bracket.</Note>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 7. Who got the most out of a player
export function MostOutOf({ data, keep, f, mgrFilter, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [n, setN] = useState(15)
  const all = useMemo(() => mostOutOf(data, keep), [data, keep])
  const q = f.q.trim().toLowerCase()
  const rows = all.filter(r => (!q || r.name.toLowerCase().includes(q)) && (!mgrFilter || r.ms.some(m => m.mgr === mgrFilter))).sort((a, b) => b.spread - a.spread)
  if (!rows.length) return <Empty muted={muted} />
  const shown = rows.slice(0, n)
  const LW = effectiveMobile ? 120 : 170, W = 640, rh = 30, H = 22 + shown.length * rh
  const xMax = Math.max(...shown.flatMap(r => r.ms.map(m => m.avg))) * 1.05
  const X = v => LW + v / xMax * (W - LW - 56)
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onMouseLeave={hide}>
        {[0, 5, 10, 15, 20, 25, 30, 35].filter(v => v <= xMax).map(v => <g key={v}><line x1={X(v)} x2={X(v)} y1={14} y2={H} stroke={text} strokeOpacity={0.07} /><text x={X(v)} y={10} textAnchor="middle" fontSize={10} fill={muted}>{v}</text></g>)}
        <text x={W - 4} y={10} textAnchor="end" fontSize={10} fill={muted}>spread</text>
        {shown.map((r, i) => {
          const y = 22 + i * rh + rh / 2
          const lo = r.ms[r.ms.length - 1].avg, hi = r.ms[0].avg
          return (
            <g key={r.name + r.pos}>
              <text x={LW - 10} y={y + 4} textAnchor="end" fontSize={11} fill={text} style={hot} onClick={() => drill.open(plV(r.name, r.pos))}>{r.name} <tspan fill={muted}>{r.pos}</tspan></text>
              <line x1={X(lo)} x2={X(hi)} y1={y} y2={y} stroke={text} strokeOpacity={0.2} strokeWidth={2} />
              {r.ms.slice().reverse().map(m => (
                <circle key={m.mgr} cx={X(m.avg)} cy={y} r={Math.min(10, 4 + Math.sqrt(m.n))} fill={colorOf(m.mgr)} fillOpacity={mgrFilter && m.mgr !== mgrFilter ? 0.25 : 0.95} stroke={d ? 'var(--fc-card)' : 'var(--fc-card)'} strokeWidth={1.5} style={hot} onClick={() => drill.open(plV(r.name, r.pos))}
                  onMouseMove={e => show(e, [`${r.name} with ${m.mgr}`, `${m.avg.toFixed(1)} points a start over ${m.n} starts (${m.years.join(', ')})`, ...r.ms.map(o => `${o.mgr}: ${o.avg.toFixed(1)} (${o.n})`)])} />
              ))}
              <text x={W - 4} y={y + 4} textAnchor="end" fontSize={11} fill={text} style={{ fontVariantNumeric: 'tabular-nums' }}>{(hi - lo).toFixed(1)}</text>
            </g>
          )
        })}
      </svg>
      {rows.length > n && <button onClick={() => setN(n + 15)} style={{ marginTop: 8, background: 'transparent', border: `1px solid ${border}`, color: muted, padding: '6px 12px', fontSize: '11px', letterSpacing: '0.1em', textTransform: 'uppercase', cursor: 'pointer' }}>Show more ({rows.length - n} left)</button>}
      <Note muted={muted}>Points per start for each manager who started the player 3+ times; bigger dot = more starts. Sorted by the gap between his best and worst manager. Different managers often had him in different seasons, so age and role explain a lot of the gap.</Note>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 8. Waiver and trade hits
export function PickupHits({ data, keep, drafted, f, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const all = useMemo(() => pickups(data, keep, drafted), [data, keep, drafted])
  const q = f.q.trim().toLowerCase()
  const rows = all.filter(p => !q || p.name.toLowerCase().includes(q))
  if (!rows.length) return <Empty muted={muted} />
  const c = pal(d)
  const top = rows.slice().sort((a, b) => b.pts - a.pts).slice(0, 12)
  const seasons = {}
  data.games.forEach(g => { if (g.type === 'REGULAR' && keep(g)) (seasons[g.mgr] ||= new Set()).add(g.year) })
  const per = {}
  rows.forEach(p => {
    const m = (per[p.mgr] ||= { mgr: p.mgr, waiver: 0, trade: 0, adds: 0, trades: 0 })
    m[p.src] += p.pts
    if (p.src === 'waiver') m.adds++; else m.trades++
  })
  const mgrs = Object.values(per).map(m => { const s = seasons[m.mgr]?.size || 1; return { ...m, s, w: m.waiver / s, t: m.trade / s, a: m.adds / s } }).sort((a, b) => b.w + b.t - a.w - a.t)
  const max = Math.max(...mgrs.map(m => m.w + m.t))
  const tradeC = d ? '#b9a5e8' : '#6b4fbf'
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1fr 1fr', gap: '28px' }}>
        <div>
          <p style={{ ...label, color: muted }}>Best pickups (points started after)</p>
          {top.map((p, i) => (
            <div key={i} onClick={() => drill.open(plV(p.name, p.pos))} style={{ ...hot, display: 'grid', gridTemplateColumns: '1fr 52px', gap: 6, padding: '6px 0', borderBottom: `1px solid ${border}`, fontSize: '12px', color: text }}>
              <div>
                <b>{p.name}</b> <span style={{ color: muted }}>{p.pos}</span>
                <span style={{ marginLeft: 6, fontSize: '10px', padding: '1px 5px', border: `1px solid ${p.src === 'trade' ? tradeC : border}`, color: p.src === 'trade' ? tradeC : muted }}>{p.src === 'trade' ? `trade from ${p.from}` : 'waiver / FA'}</span>
                <div style={{ color: muted }}><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: colorOf(p.mgr), marginRight: 6 }} />{p.mgr} · {p.year}, week {p.week} · {p.starts} starts</div>
              </div>
              <span style={{ textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{p.pts.toFixed(0)}</span>
            </div>
          ))}
        </div>
        <div>
          <p style={{ ...label, color: muted }}>Points a season from in-season adds</p>
          {mgrs.map(m => (
            <div key={m.mgr} onClick={() => drill.open(mgrV(m.mgr))} style={{ ...hot, display: 'grid', gridTemplateColumns: '96px 1fr 40px', gap: 8, alignItems: 'center', padding: '4px 0' }} onMouseLeave={hide}
              onMouseMove={e => show(e, [m.mgr, `${m.s} season${m.s > 1 ? 's' : ''}`, `Waiver / FA: ${m.w.toFixed(0)} started pts a season from ${m.a.toFixed(1)} adds`, `Trades: ${m.t.toFixed(0)} started pts a season from ${m.trades} players in total`])}>
              <span style={{ fontSize: '12px', color: text }}>{m.mgr}</span>
              <div style={{ display: 'flex', height: 12, background: c.track, borderRadius: 2 }}>
                <div style={{ width: `${m.w / max * 100}%`, background: colorOf(m.mgr) }} />
                <div style={{ width: `${m.t / max * 100}%`, background: tradeC, marginLeft: m.t ? 2 : 0, borderRadius: '0 4px 4px 0' }} />
              </div>
              <span style={{ fontSize: '12px', color: text, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{(m.w + m.t).toFixed(0)}</span>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 14, fontSize: '11px', color: muted, marginTop: 8 }}>
            <span><i style={{ display: 'inline-block', width: 10, height: 10, background: muted, marginRight: 4 }} />waiver / FA (manager color)</span>
            <span><i style={{ display: 'inline-block', width: 10, height: 10, background: tradeC, marginRight: 4 }} />trade</span>
          </div>
        </div>
      </div>
      <Note muted={muted}>A pickup is any player who joined a roster after that manager&apos;s draft; points count only weeks he was started from then on (regular season and winners bracket). Trades are inferred: a player who moved from one team to another the same week a player went the other way. Two players dropped and claimed between the same two teams in one week could be miscounted as a trade.</Note>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 9. Kicker and defense: stream or hold
export function Streaming({ data, keep, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const all = useMemo(() => streaming(data, keep), [data, keep])
  if (!all.length) return <Empty muted={muted} />
  const panel = pos => {
    const pts = all.filter(x => x.pos === pos)
    const W = 320, H = 230, L = 34, R = 10, T = 12, B = 34
    const xMax = Math.max(...pts.map(p => p.distinct)) + 1
    const yAbs = Math.max(3, ...pts.map(p => Math.abs(p.vs))) * 1.1
    const X = v => L + v / xMax * (W - L - R), Y = v => T + (1 - (v + yAbs) / (2 * yAbs)) * (H - T - B)
    const n = pts.length, mx = pts.reduce((a, p) => a + p.distinct, 0) / n, my = pts.reduce((a, p) => a + p.vs, 0) / n
    const sxy = pts.reduce((a, p) => a + (p.distinct - mx) * (p.vs - my), 0), sxx = pts.reduce((a, p) => a + (p.distinct - mx) ** 2, 0), syy = pts.reduce((a, p) => a + (p.vs - my) ** 2, 0)
    const b = sxx ? sxy / sxx : 0, r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0
    const hold = pts.filter(p => p.distinct <= 2), strm = pts.filter(p => p.distinct >= 5)
    const avg = a => (a.length ? a.reduce((t, p) => t + p.vs, 0) / a.length : null)
    return (
      <div key={pos}>
        <p style={{ ...label, color: muted }}>{pos === 'K' ? 'Kickers' : 'Defenses'}</p>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onMouseLeave={hide}>
          {[-yAbs * 0.66, 0, yAbs * 0.66].map(v => Math.round(v)).map(v => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={text} strokeOpacity={v === 0 ? 0.3 : 0.08} /><text x={L - 5} y={Y(v) + 3} textAnchor="end" fontSize={9} fill={muted}>{v > 0 ? '+' : ''}{v}</text></g>)}
          {Array.from({ length: xMax }, (_, i) => i + 1).filter(v => v % 2 === 1).map(v => <text key={v} x={X(v)} y={H - B + 13} textAnchor="middle" fontSize={9} fill={muted}>{v}</text>)}
          <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fontSize={9} fill={muted}>different {pos === 'K' ? 'kickers' : 'defenses'} started that season</text>
          <line x1={X(1)} y1={Y(my + b * (1 - mx))} x2={X(xMax - 1)} y2={Y(my + b * (xMax - 1 - mx))} stroke={text} strokeOpacity={0.35} strokeDasharray="4 3" />
          {pts.map(p => (
            <circle key={p.year + p.mgr} cx={X(p.distinct) + ((p.year % 7) - 3) * 1.6} cy={Y(p.vs)} r={4.5} fill={colorOf(p.mgr)} fillOpacity={0.85} stroke={d ? 'var(--fc-card)' : 'var(--fc-card)'} strokeWidth={1.2} style={hot} onClick={() => drill.open({ type: 'team', mgr: p.mgr, year: p.year })}
              onMouseMove={e => show(e, [`${p.mgr} ${p.year}`, `${p.distinct} different ${pos} in ${p.n} starts`, `${p.ppg.toFixed(1)} a start (${fmt(p.vs)} vs league)`, `Most used: ${p.top[0]} (${p.top[1]})`])} />
          ))}
        </svg>
        <p style={{ fontSize: '11px', color: muted, lineHeight: 1.5 }}>
          r = {r.toFixed(2)}. Held (1–2 used): {avg(hold) == null ? '—' : `${fmt(avg(hold))}/start`} ({hold.length} seasons). Streamed (5+): {avg(strm) == null ? '—' : `${fmt(avg(strm))}/start`} ({strm.length} seasons).
        </p>
      </div>
    )
  }
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1fr 1fr', gap: '24px' }}>{['K', 'D/ST'].map(panel)}</div>
      <Note muted={muted}>Each dot is a team-season: how many different kickers or defenses it started, and their points per start vs. that season&apos;s league average at the position. Regular season. The arrow runs both ways: a team stuck with a bad kicker or defense goes looking for another, so heavy streaming is partly a sign of a bad start, not only a cause.</Note>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}
