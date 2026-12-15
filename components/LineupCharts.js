'use client'
import { useMemo, useRef, useState } from 'react'
import { normName } from '../lib/lineupHistory'
import { useDrill } from './DrillDown'

// Charts built from the weekly-lineup history (2019 on): where a team's
// started points came from.

const signed = v => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`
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
const corr = (a, b) => {
  const n = a.length
  if (n < 3) return null
  const ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n
  let num = 0, da = 0, db = 0
  for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2 }
  return da && db ? num / Math.sqrt(da * db) : null
}
const inRange = (f, y) => (f.from === 'all' || y >= Number(f.from)) && (f.to === 'all' || y <= Number(f.to))

// team-season -> { row (power row), started, byPos, drafted, added, players[] }
export function teamSources(lineup, powerRows, picks, mgrOf) {
  const rowBy = Object.fromEntries(powerRows.map(r => [`${r.year}|${r.name}`, r]))
  const drafted = new Set()
  picks.forEach(p => {
    const m = mgrOf(p.manager_name)
    if (m) drafted.add(`${p.season}|${m.name}|${normName(p.player_name)}`)
  })
  const draftYears = new Set(picks.map(p => p.season))
  const teams = {}
  lineup.forEach(l => {
    const row = rowBy[`${l.year}|${l.manager}`]
    if (!row || !l.startedPts) return
    const t = (teams[row.id] ||= { row, started: 0, byPos: {}, drafted: 0, added: 0, players: [], hasDraft: draftYears.has(l.year) })
    const own = drafted.has(`${l.year}|${l.manager}|${normName(l.player)}`)
    t.started += l.startedPts
    t.byPos[l.pos] = (t.byPos[l.pos] || 0) + l.startedPts
    if (own) t.drafted += l.startedPts; else t.added += l.startedPts
    t.players.push({ ...l, own })
  })
  return Object.values(teams)
}

// ---- 3. Drafted vs. picked up
export function DraftedVsAdded({ sources, f, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const pts = sources.filter(t => t.hasDraft && inRange(f, t.row.year) && (f.mgr === 'all' || t.row.slug === f.mgr))
    .map(t => ({ ...t, pct: t.drafted / t.started * 100 }))
  const all = sources.filter(t => t.hasDraft).map(t => ({ ...t, pct: t.drafted / t.started * 100 }))
  const r = corr(pts.map(p => p.pct), pts.map(p => p.row.score))
  const lo = Math.min(...all.map(p => p.pct)) - 3, hi = Math.max(...all.map(p => p.pct)) + 3
  const sLo = Math.min(...all.map(p => p.row.score)) - 5, sHi = Math.max(...all.map(p => p.row.score)) + 5
  const W = 640, H = 340, L = 44, R = 14, T = 14, B = 40
  const X = v => L + (v - lo) / (hi - lo) * (W - L - R), Y = v => T + (1 - (v - sLo) / (sHi - sLo)) * (H - T - B)
  // least-squares trend
  const n = pts.length
  let line = null
  if (n >= 3) {
    const mx = pts.reduce((a, p) => a + p.pct, 0) / n, my = pts.reduce((a, p) => a + p.row.score, 0) / n
    const sxy = pts.reduce((a, p) => a + (p.pct - mx) * (p.row.score - my), 0), sxx = pts.reduce((a, p) => a + (p.pct - mx) ** 2, 0)
    const b = sxx ? sxy / sxx : 0
    line = [[lo, my + b * (lo - mx)], [hi, my + b * (hi - mx)]]
  }
  const byMgr = {}
  pts.forEach(p => { const m = (byMgr[p.row.slug] ||= { slug: p.row.slug, name: p.row.name, d: 0, s: 0, n: 0 }); m.d += p.drafted; m.s += p.started; m.n++ })
  const mgrs = Object.values(byMgr).map(m => ({ ...m, pct: m.d / m.s * 100 })).sort((a, b) => b.pct - a.pct)
  const lg = all.reduce((a, p) => a + p.drafted, 0) / Math.max(1, all.reduce((a, p) => a + p.started, 0)) * 100
  const top = (t, own) => t.players.filter(p => p.own === own).sort((a, b) => b.startedPts - a.startedPts).slice(0, 3).map(p => `${p.player} ${p.startedPts.toFixed(0)}`).join(', ') || '—'
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1.6fr 1fr', gap: '22px' }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onMouseLeave={hide}>
          {[sLo, (sLo + sHi) / 2, sHi].map(v => Math.round(v / 10) * 10).map(v => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={text} strokeOpacity={0.08} />
              <text x={L - 6} y={Y(v) + 3} textAnchor="end" fontSize={10} fill={muted}>{v}</text>
            </g>
          ))}
          {[0, 25, 50, 75, 100].filter(v => v >= lo && v <= hi).map(v => (
            <g key={v}>
              <line x1={X(v)} x2={X(v)} y1={T} y2={H - B} stroke={text} strokeOpacity={0.08} />
              <text x={X(v)} y={H - B + 14} textAnchor="middle" fontSize={10} fill={muted}>{v}%</text>
            </g>
          ))}
          <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fontSize={10} fill={muted}>share of started points from the manager&apos;s own draft picks</text>
          <text x={12} y={(T + H - B) / 2} textAnchor="middle" fontSize={10} fill={muted} transform={`rotate(-90 12 ${(T + H - B) / 2})`}>power score</text>
          {line && <line x1={X(line[0][0])} y1={Y(line[0][1])} x2={X(line[1][0])} y2={Y(line[1][1])} stroke={text} strokeOpacity={0.35} strokeDasharray="5 4" />}
          {pts.map(p => (
            <circle key={p.row.id} cx={X(p.pct)} cy={Y(p.row.score)} r={p.row.champ ? 7 : 5.5} fill={colorOf(p.row.slug)} fillOpacity={0.9}
              stroke={p.row.champ ? (d ? '#d28e05' : '#f2a600') : (d ? 'var(--fc-card)' : 'var(--fc-card)')} strokeWidth={p.row.champ ? 3 : 1.5} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'team', id: p.row.id })}
              onMouseMove={e => show(e, [`${p.row.name} ${p.row.year}${p.row.champ ? ' 🏆' : ''}`, `${p.pct.toFixed(0)}% of started points from own picks`, `power score ${p.row.score.toFixed(1)} · ${p.row.w}-${p.row.l}${p.row.result ? ` · ${p.row.result}` : ''}`, `drafted: ${top(p, true)}`, `added: ${top(p, false)}`])} />
          ))}
        </svg>
        <div>
          <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>Share from own picks, by manager</p>
          {mgrs.map(m => (
            <div key={m.slug} onClick={() => drill.open({ type: 'manager', slug: m.slug })} style={{ cursor: 'pointer', display: 'grid', gridTemplateColumns: '96px 1fr 40px', gap: '8px', alignItems: 'center', padding: '4px 0' }}>
              <span style={{ fontSize: '12px', color: text }}>{m.name}</span>
              <div style={{ position: 'relative', height: 12, background: d ? 'rgba(255,255,255,0.07)' : 'rgba(13,33,82,0.08)', borderRadius: 2 }}>
                <div style={{ width: `${m.pct}%`, height: '100%', background: colorOf(m.slug), borderRadius: '0 4px 4px 0' }} />
                <div style={{ position: 'absolute', left: `${lg}%`, top: -3, bottom: -3, width: 1.5, background: text, opacity: 0.5 }} />
              </div>
              <span style={{ fontSize: '12px', color: text, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{m.pct.toFixed(0)}%</span>
            </div>
          ))}
          <p style={{ fontSize: '11px', color: muted, marginTop: '6px' }}>Line = league average ({lg.toFixed(0)}%).</p>
        </div>
      </div>
      <p style={{ fontSize: '11px', color: muted, marginTop: '12px', lineHeight: 1.5 }}>
        Each dot is a team-season ({pts.length} shown); gold ring = champion. Started points from players the manager drafted that year, vs. everyone else they started (waiver pickups, free agents and trades).
        {r != null ? ` Correlation with power score: r = ${r.toFixed(2)}.` : ''} Exact weekly lineups, regular season only; 2019 onward because ESPN keeps no older lineups.
      </p>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- 4. Roster build by position
export function RosterBuild({ sources, f, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [showN, setShowN] = useState(10)
  // per team-season: started PPG from each position vs. that season's league average for the position
  const data = useMemo(() => {
    const lgBy = {}
    sources.forEach(t => POS.forEach(p => {
      const k = `${t.row.year}|${p}`
      const v = (t.byPos[p] || 0) / t.row.games
      ;(lgBy[k] ||= []).push(v)
    }))
    const lgAvg = Object.fromEntries(Object.entries(lgBy).map(([k, a]) => [k, a.reduce((x, y) => x + y, 0) / a.length]))
    return sources.map(t => ({
      ...t,
      vs: Object.fromEntries(POS.map(p => {
        const avg = lgAvg[`${t.row.year}|${p}`]
        return [p, avg ? ((t.byPos[p] || 0) / t.row.games / avg - 1) * 100 : 0]
      })),
      share: Object.fromEntries(POS.map(p => [p, (t.byPos[p] || 0) / t.started * 100])),
    }))
  }, [sources])
  const pts = data.filter(t => inRange(f, t.row.year) && (f.mgr === 'all' || t.row.slug === f.mgr))
  const W = 260, H = 200, L = 30, R = 8, T = 22, B = 26
  const sLo = Math.min(...data.map(t => t.row.score)) - 4, sHi = Math.max(...data.map(t => t.row.score)) + 4
  const posColor = { QB: '#4285F4', RB: '#34A853', WR: '#e0a800', TE: '#EA4335', K: '#46BDC6', 'D/ST': '#8b93a7' }
  const sorted = [...pts].sort((a, b) => b.row.score - a.row.score)
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>Points from each position vs. league average, against power score</p>
      <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr 1fr' : 'repeat(3, 1fr)', gap: '14px' }}>
        {POS.map(p => {
          const xs = data.map(t => t.vs[p])
          const lo = Math.min(-40, ...xs), hi = Math.max(40, ...xs)
          const X = v => L + (v - lo) / (hi - lo) * (W - L - R), Y = v => T + (1 - (v - sLo) / (sHi - sLo)) * (H - T - B)
          const r = corr(pts.map(t => t.vs[p]), pts.map(t => t.row.score))
          return (
            <svg key={p} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onMouseLeave={hide}>
              <text x={L} y={13} fontSize={12} fontWeight={600} fill={text}>{p}</text>
              <text x={W - R} y={13} textAnchor="end" fontSize={10} fill={muted}>{r != null ? `r = ${r.toFixed(2)}` : ''}</text>
              <line x1={X(0)} x2={X(0)} y1={T} y2={H - B} stroke={text} strokeOpacity={0.25} strokeDasharray="3 3" />
              <line x1={L} x2={W - R} y1={Y(50)} y2={Y(50)} stroke={text} strokeOpacity={0.12} />
              <text x={L - 4} y={Y(50) + 3} textAnchor="end" fontSize={8} fill={muted}>50</text>
              {[lo, 0, hi].map(v => <text key={v} x={X(v)} y={H - 10} textAnchor="middle" fontSize={8} fill={muted}>{v === 0 ? 'avg' : signed(v).replace('.0', '')}</text>)}
              {pts.map(t => (
                <circle key={t.row.id} cx={X(t.vs[p])} cy={Y(t.row.score)} r={3.5} fill={colorOf(t.row.slug)} fillOpacity={0.8}
                  stroke={t.row.champ ? (d ? '#d28e05' : '#f2a600') : 'none'} strokeWidth={2} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'team', id: t.row.id })}
                  onMouseMove={e => show(e, [`${t.row.name} ${t.row.year}${t.row.champ ? ' 🏆' : ''}`, `${p} points ${signed(t.vs[p])} vs. league avg`, `${p} share of started points: ${t.share[p].toFixed(1)}%`, `power score ${t.row.score.toFixed(1)}`])} />
              ))}
            </svg>
          )
        })}
      </div>
      <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, margin: '22px 0 8px' }}>Where each team&apos;s started points came from (best power score first)</p>
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '11px', color: muted, marginBottom: '8px' }}>
        {POS.map(p => <span key={p}><span style={{ display: 'inline-block', width: 10, height: 10, background: posColor[p], marginRight: 5, verticalAlign: -1 }} />{p}</span>)}
      </div>
      {sorted.slice(0, showN).map(t => (
        <div key={t.row.id} onClick={() => drill.open({ type: 'team', id: t.row.id })} style={{ cursor: 'pointer', display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '170px 1fr 44px', gap: effectiveMobile ? '3px' : '10px', alignItems: 'center', padding: '4px 0' }}>
          <span style={{ fontSize: '12px', color: text }}>
            <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: colorOf(t.row.slug), marginRight: 6 }} />
            {t.row.year} {t.row.name}{t.row.champ ? ' 🏆' : ''}
          </span>
          <div style={{ display: 'flex', height: 14, gap: 2 }}>
            {POS.map(p => t.share[p] > 0 && (
              <div key={p} style={{ width: `${t.share[p]}%`, background: posColor[p] }}
                onMouseMove={e => show(e, [`${t.row.name} ${t.row.year} · ${p}`, `${t.share[p].toFixed(1)}% of started points`, `${signed(t.vs[p])} vs. league average ${p} scoring`, ...t.players.filter(x => x.pos === p).sort((a, b) => b.startedPts - a.startedPts).slice(0, 3).map(x => `${x.player}: ${x.startedPts.toFixed(1)} in ${x.starts} starts`)])}
                onMouseLeave={hide} />
            ))}
          </div>
          {!effectiveMobile && <span style={{ fontSize: '11px', color: muted, textAlign: 'right' }}>{t.row.score.toFixed(1)}</span>}
        </div>
      ))}
      {sorted.length > showN && (
        <button onClick={() => setShowN(n => n + 15)} style={{ marginTop: '10px', padding: '5px 10px', fontSize: '11px', cursor: 'pointer', fontFamily: "'Inter', sans-serif", background: 'none', border: `1px solid ${border}`, color: text, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          Show more ({sorted.length - showN} left)
        </button>
      )}
      <p style={{ fontSize: '11px', color: muted, marginTop: '12px', lineHeight: 1.5 }}>
        Exact started points from weekly lineups, regular season, 2019 onward ({pts.length} team-seasons shown). FLEX starts count toward the player&apos;s own position.
        r shows how strongly beating the league at that position goes with a higher power score; with about 70 team-seasons, anything under about 0.25 is weak.
      </p>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}
