'use client'
import { useMemo, useRef, useState } from 'react'
import { useDrill } from './DrillDown'

const isPlayed = m => m.home_score != null && m.away_score != null && (m.home_score > 0 || m.away_score > 0)
const ordinal = n => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}
const signed = v => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`

// One row per team per played regular-season week, with where that score
// ranked league-wide that week.
export function weeklyRows(matchups, teams) {
  const teamById = Object.fromEntries(teams.map(t => [t.id, t]))
  const byWeek = {}
  matchups.forEach(m => {
    if (m.is_playoff || !isPlayed(m)) return
    const hid = m.home_team?.id ?? m.home_team_id, aid = m.away_team?.id ?? m.away_team_id
    const year = teamById[hid]?.season?.year
    if (!year) return
    const k = `${year}|${m.week}`
    ;(byWeek[k] ||= []).push([hid, m.home_score, m.away_score], [aid, m.away_score, m.home_score])
  })
  const out = []
  Object.entries(byWeek).forEach(([k, list]) => {
    const [year, week] = k.split('|').map(Number)
    const avg = list.reduce((a, x) => a + x[1], 0) / list.length
    list.forEach(([tid, s, o]) => {
      const t = teamById[tid]
      if (!t) return
      const above = list.filter(x => x[1] > s).length
      const below = list.filter(x => x[1] < s).length
      out.push({
        year, week, tid, slug: t.manager?.slug, mgr: t.manager?.name || '?',
        s, o, win: s > o, vs: (s / avg - 1) * 100, rank: above + 1, n: list.length,
        ap: list.length > 1 ? below / (list.length - 1) : 0,
        champ: t.playoff_result === 'Champion', fin: t.final_standing, res: t.playoff_result, w: t.wins, l: t.losses,
      })
    })
  })
  return out.sort((a, b) => a.year - b.year || a.week - b.week)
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
  const w = 230
  return (
    <div style={{
      position: 'absolute', left: Math.max(0, Math.min(tip.x + 14, (box.current?.clientWidth || 600) - w)), top: tip.y + 16, pointerEvents: 'none',
      background: d ? '#2b3242' : '#fff', border: `1px solid ${border}`, padding: '8px 10px', fontSize: '12px', color: text, lineHeight: 1.45, width: w, zIndex: 5,
    }}>
      {tip.lines.map((l, i) => <div key={i} style={{ fontWeight: i === 0 ? 600 : 400 }}>{l}</div>)}
    </div>
  )
}

const ramp = d => ({
  lo: d ? [239, 107, 94] : [192, 57, 43],
  mid: d ? [74, 74, 71] : [207, 207, 202],
  hi: d ? [79, 191, 122] : [31, 138, 76],
})
const divColor = (v, pal) => {
  const t = Math.max(-1, Math.min(1, v / 30)), e = t >= 0 ? pal.hi : pal.lo, a = Math.abs(t) ** 0.8
  return `rgb(${pal.mid.map((m, i) => Math.round(m + (e[i] - m) * a)).join(',')})`
}

// ---- Weekly heatmap: one row per manager, one cell per week of their career
export function WeeklyHeatmap({ weeks, managers, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const pal = ramp(d)
  const years = [...new Set(weeks.map(w => w.year))].sort((a, b) => a - b)
  const maxW = {}
  weeks.forEach(w => { maxW[w.year] = Math.max(maxW[w.year] || 0, w.week) })
  const cw = 6, gap = 8, LW = 96, RW = 58, rh = 22
  const xs = {}
  let x = LW
  years.forEach(y => { xs[y] = x; x += maxW[y] * cw + gap })
  const W = x + RW, H = 22 + managers.length * rh
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ overflowX: 'auto' }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', minWidth: effectiveMobile ? 760 : 0, display: 'block' }} onMouseLeave={hide}>
          {years.map(y => (
            <text key={y} x={xs[y] + maxW[y] * cw / 2} y={11} textAnchor="middle" fontSize={10} fill={muted}>&apos;{String(y).slice(2)}</text>
          ))}
          <text x={W - RW / 2} y={11} textAnchor="middle" fontSize={10} fill={muted}>career</text>
          {managers.map(([slug, name], i) => {
            const y0 = 18 + i * rh
            const mine = weeks.filter(w => w.slug === slug)
            const avg = mine.length ? mine.reduce((a, w) => a + w.vs, 0) / mine.length : null
            const champYears = [...new Set(mine.filter(w => w.champ).map(w => w.year))]
            return (
              <g key={slug}>
                <text x={LW - 8} y={y0 + 12} textAnchor="end" fontSize={11} fill={text}>{name}</text>
                {mine.map(w => (
                  <rect key={`${w.year}-${w.week}`} x={xs[w.year] + (w.week - 1) * cw} y={y0} width={cw - 1} height={15} fill={divColor(w.vs, pal)} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'game', tid: w.tid, week: w.week })}
                    onMouseMove={e => show(e, [`${name} · ${w.year} week ${w.week}`, `${w.s.toFixed(1)} vs ${w.o.toFixed(1)} · ${w.win ? 'W' : 'L'}`, `${signed(w.vs)} vs league avg · ${ordinal(w.rank)} of ${w.n}`])} />
                ))}
                {champYears.map(y => <rect key={y} x={xs[y]} y={y0 + 16.5} width={maxW[y] * cw - 1} height={2.5} fill={d ? '#d28e05' : '#f2a600'} />)}
                {avg != null && <text x={W - RW / 2} y={y0 + 12} textAnchor="middle" fontSize={11} fill={text} style={{ fontVariantNumeric: 'tabular-nums' }}>{signed(avg)}</text>}
              </g>
            )
          })}
        </svg>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', fontSize: '11px', color: muted, marginTop: '10px' }}>
        <span>-30%</span>
        <span style={{ width: 150, height: 8, background: `linear-gradient(90deg, ${[-30, -15, 0, 15, 30].map(v => divColor(v, pal)).join(',')})` }} />
        <span>+30% vs. league average that week</span>
        <span style={{ marginLeft: 10 }}><span style={{ display: 'inline-block', width: 18, height: 3, background: d ? '#d28e05' : '#f2a600', verticalAlign: 3, marginRight: 5 }} />champion season</span>
      </div>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- Bad-luck weeks: top-3 scores that lost vs bottom-3 scores that won
export function LuckWeeks({ weeks, managers, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const slugs = new Set(managers.map(([s]) => s))
  const pool = weeks.filter(w => slugs.has(w.slug))
  const unlucky = pool.filter(w => !w.win && w.rank <= 3)
  const lucky = pool.filter(w => w.win && w.rank >= w.n - 2)
  const rows = managers.map(([slug, name]) => {
    const u = unlucky.filter(w => w.slug === slug), l = lucky.filter(w => w.slug === slug)
    return { slug, name, u, l, net: l.length - u.length }
  }).sort((a, b) => b.net - a.net || b.l.length - a.l.length)
  const mx = Math.max(1, ...rows.map(r => Math.max(r.u.length, r.l.length)))
  const LW = effectiveMobile ? 92 : 110, half = effectiveMobile ? 120 : 300, rh = 26
  const W = LW + half * 2 + 46, H = 26 + rows.length * rh, cx = LW + half
  const lo = d ? '#ef6b5e' : '#c0392b', hi = d ? '#4fbf7a' : '#1f8a4c'
  const sc = v => v / mx * (half - 24)
  const list = (arr, fmt) => arr.slice(0, 6).map(fmt)
  const td = { padding: '5px 6px', borderBottom: `1px solid ${border}`, fontSize: '12px', color: text }
  const table = (title, arr) => (
    <div>
      <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>{title}</p>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <tbody>
          {list(arr, w => (
            <tr key={`${w.tid}-${w.week}`} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'game', tid: w.tid, week: w.week })}>
              <td style={td}><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: colorOf(w.slug), marginRight: 6 }} />{w.mgr}</td>
              <td style={{ ...td, color: muted }}>{w.year} wk {w.week}</td>
              <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{w.s.toFixed(1)}-{w.o.toFixed(1)}</td>
              <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: muted }}>{signed(w.vs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
  const detail = arr => arr.length ? arr.slice(0, 8).map(w => `${w.year} wk ${w.week}: ${w.s.toFixed(1)}-${w.o.toFixed(1)} (${ordinal(w.rank)} of ${w.n})`) : ['none']
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onMouseLeave={hide}>
        <text x={cx - 8} y={12} textAnchor="end" fontSize={10} fill={lo} letterSpacing="0.1em">← UNLUCKY LOSSES</text>
        <text x={cx + 8} y={12} fontSize={10} fill={hi} letterSpacing="0.1em">LUCKY WINS →</text>
        <text x={W - 4} y={12} textAnchor="end" fontSize={10} fill={muted}>NET</text>
        {rows.map((r, i) => {
          const y = 22 + i * rh
          return (
            <g key={r.slug}>
              <text x={LW - 10} y={y + 13} textAnchor="end" fontSize={11} fill={text}>{r.name}</text>
              <rect x={cx - 1 - sc(r.u.length)} y={y + 3} width={Math.max(sc(r.u.length), 0.01)} height={14} rx={2} fill={lo} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'manager', slug: r.slug })}
                onMouseMove={e => show(e, [`${r.name} · ${r.u.length} unlucky loss${r.u.length === 1 ? '' : 'es'}`, ...detail(r.u)])} />
              <rect x={cx + 1} y={y + 3} width={Math.max(sc(r.l.length), 0.01)} height={14} rx={2} fill={hi} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'manager', slug: r.slug })}
                onMouseMove={e => show(e, [`${r.name} · ${r.l.length} lucky win${r.l.length === 1 ? '' : 's'}`, ...detail(r.l)])} />
              {r.u.length > 0 && <text x={cx - sc(r.u.length) - 6} y={y + 14} textAnchor="end" fontSize={10} fill={muted}>{r.u.length}</text>}
              {r.l.length > 0 && <text x={cx + sc(r.l.length) + 6} y={y + 14} fontSize={10} fill={muted}>{r.l.length}</text>}
              <text x={W - 4} y={y + 14} textAnchor="end" fontSize={12} fontWeight={600} fill={text}>{r.net > 0 ? '+' : ''}{r.net}</text>
            </g>
          )
        })}
        <line x1={cx} x2={cx} y1={18} y2={H} stroke={text} strokeOpacity={0.3} />
      </svg>
      <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1fr 1fr', gap: '20px', marginTop: '22px' }}>
        {table('Best scores that lost', pool.filter(w => !w.win).sort((a, b) => b.vs - a.vs))}
        {table('Worst scores that won', pool.filter(w => w.win).sort((a, b) => a.vs - b.vs))}
      </div>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- All-play race: running all-play % by week, one panel per season
export function AllPlayRace({ weeks, selected, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [hover, setHover] = useState(null)
  const seasons = useMemo(() => {
    const ys = [...new Set(weeks.map(w => w.year))].sort((a, b) => b - a)
    const latest = ys[0]
    return ys.map(year => {
      const wk = weeks.filter(w => w.year === year)
      const nW = Math.max(...wk.map(w => w.week))
      const tids = [...new Set(wk.map(w => w.tid))]
      const lines = tids.map(tid => {
        const ws = wk.filter(w => w.tid === tid).sort((a, b) => a.week - b.week)
        let c = 0
        return { tid, ws, pts: ws.map((w, i) => [w.week, (c += w.ap) / (i + 1)]), champ: ws[0].champ, slug: ws[0].slug, mgr: ws[0].mgr }
      })
      return { year, nW, lines, live: year === latest && lines.every(l => l.ws[0].fin == null) }
    })
  }, [weeks])
  const all = !selected || selected.length === 0
  const W = 520, H = 230, L = 34, R = 104, T = 22, B = 22
  const faded = d ? 'rgba(255,255,255,0.18)' : 'rgba(13,33,82,0.16)'
  return (
    <div ref={box} style={{ position: 'relative', display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1fr 1fr', gap: '18px' }}>
      {seasons.map(({ year, nW, lines, live }) => {
        const X = w => L + (w - 1) / Math.max(nW - 1, 1) * (W - L - R)
        const Y = v => T + (1 - v) * (H - T - B)
        const isOn = l => all || selected.includes(l.slug)
        const ends = lines.map(l => ({ ...l, v: l.pts[l.pts.length - 1][1] })).sort((a, b) => b.v - a.v)
        const labels = ends.filter((e, i) => (all ? e.champ || i === 0 || i === ends.length - 1 : isOn(e)))
        let lastY = -99
        const placed = labels.map(e => { const yy = Math.max(Y(e.v) + 3, lastY + 11); lastY = yy; return { ...e, yy } })
        const order = [...lines].sort((a, b) => (isOn(a) - isOn(b)) || (a.champ - b.champ) || ((hover === a.tid) - (hover === b.tid)))
        return (
          <svg key={year} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onMouseLeave={() => { hide(); setHover(null) }}>
            <text x={L} y={13} fontSize={12} fontWeight={600} fill={text}>{year}{live ? ' (in progress)' : ''}</text>
            {[0, 0.25, 0.5, 0.75, 1].map(v => (
              <g key={v}>
                <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={text} strokeOpacity={v === 0.5 ? 0.35 : 0.08} strokeDasharray={v === 0.5 ? '4 3' : undefined} />
                <text x={L - 5} y={Y(v) + 3} textAnchor="end" fontSize={9} fill={muted}>{v * 100}%</text>
              </g>
            ))}
            {[1, Math.ceil(nW / 2), nW].map(w => <text key={w} x={X(w)} y={H - 6} textAnchor="middle" fontSize={9} fill={muted}>wk {w}</text>)}
            {order.map(l => {
              const on = isOn(l)
              const hot = hover === l.tid
              const last = l.pts[l.pts.length - 1]
              return (
                <path key={l.tid} d={'M' + l.pts.map(([w, v]) => `${X(w)},${Y(v)}`).join('L')} fill="none"
                  stroke={on ? colorOf(l.slug) : faded} strokeLinejoin="round"
                  strokeWidth={hot ? 3.4 : l.champ && on ? 3 : 1.6}
                  strokeOpacity={hover && !hot ? 0.15 : on ? (l.champ ? 1 : 0.8) : 1} style={{ cursor: 'pointer' }} onClick={() => drill.open({ type: 'team', id: l.tid })}
                  onMouseMove={e => { setHover(l.tid); show(e, [`${l.mgr} · ${year}${l.champ ? ' · Champion' : ''}`, `all-play ${(last[1] * 100).toFixed(1)}% after week ${last[0]}`, `record ${l.ws[0].w}-${l.ws[0].l}${l.ws[0].res ? ` · ${l.ws[0].res}` : ''}`]) }} />
              )
            })}
            {placed.map(e => (
              <text key={e.tid} x={W - R + 5} y={e.yy} fontSize={10} fontWeight={e.champ ? 600 : 400} fill={text}>{e.mgr}{e.champ ? ' 🏆' : ''}</text>
            ))}
          </svg>
        )
      })}
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}

// ---- Streaks: longest runs across a manager's whole career (regular season)
const STREAK_TYPES = [
  ['win', 'Win streaks', w => w.win],
  ['loss', 'Losing streaks', w => !w.win],
  ['hot', 'Above-average weeks', w => w.vs > 0],
  ['cold', 'Below-average weeks', w => w.vs <= 0],
]
export function Streaks({ weeks, managers, colorOf, d, text, muted, border, effectiveMobile }) {
  const drill = useDrill()
  const { tip, box, show, hide } = useTip()
  const [type, setType] = useState('win')
  const [, label, test] = STREAK_TYPES.find(t => t[0] === type)
  const latestYear = Math.max(...weeks.map(w => w.year))
  const { top, active } = useMemo(() => {
    const runs = [], active = []
    managers.forEach(([slug, name]) => {
      const games = weeks.filter(w => w.slug === slug).sort((a, b) => a.year - b.year || a.week - b.week)
      let cur = []
      const close = () => { if (cur.length >= 2) runs.push({ slug, name, games: cur }) }
      games.forEach(g => { if (test(g)) cur.push(g); else { close(); cur = [] } })
      close()
      const last = games[games.length - 1]
      if (last && last.year === latestYear) {
        let n = 0
        for (let i = games.length - 1; i >= 0 && test(games[i]); i--) n++
        active.push({ slug, name, n })
      }
    })
    runs.sort((a, b) => b.games.length - a.games.length || b.games[0].year - a.games[0].year)
    return { top: runs.slice(0, 12), active: active.sort((a, b) => b.n - a.n) }
  }, [weeks, managers, type, latestYear])
  const mx = Math.max(1, ...top.map(r => r.games.length))
  const span = r => {
    const a = r.games[0], b = r.games[r.games.length - 1]
    return a.year === b.year ? `${a.year} wk ${a.week}-${b.week}` : `${a.year} wk ${a.week} → ${b.year} wk ${b.week}`
  }
  const btn = on => ({
    padding: '5px 10px', fontSize: '11px', cursor: 'pointer', fontFamily: "'Inter', sans-serif",
    border: `1px solid ${border}`, background: on ? text : 'transparent', color: on ? (d ? '#1a1f2b' : '#fff') : muted,
  })
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '14px' }}>
        {STREAK_TYPES.map(([k, l]) => <button key={k} onClick={() => setType(k)} style={btn(type === k)}>{l}</button>)}
      </div>
      {top.map((r, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '120px 1fr 190px', gap: effectiveMobile ? '3px' : '12px', alignItems: 'center', padding: '5px 0' }}
          onMouseMove={e => show(e, [`${r.name}: ${r.games.length} straight`, span(r), ...r.games.slice(0, 12).map(g => `${g.year} wk ${g.week}: ${g.s.toFixed(1)}-${g.o.toFixed(1)} ${g.win ? 'W' : 'L'} (${signed(g.vs)})`), ...(r.games.length > 12 ? ['…'] : [])])}
          onMouseLeave={hide}>
          <div style={{ fontSize: '12px', color: text }}><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: colorOf(r.slug), marginRight: 6 }} />{r.name}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ display: 'flex', gap: '2px', flex: 1 }}>
              {r.games.map((g, k) => <div key={k} title={`${g.year} wk ${g.week}: ${g.s.toFixed(1)}-${g.o.toFixed(1)}`} onClick={() => drill.open({ type: 'game', tid: g.tid, week: g.week })} style={{ cursor: 'pointer', flex: `0 0 calc(${100 / mx}% - 2px)`, height: 14, background: colorOf(r.slug), opacity: 0.85, borderRadius: k === r.games.length - 1 ? '0 4px 4px 0' : 0 }} />)}
            </div>
            <span style={{ fontSize: '13px', color: text, fontVariantNumeric: 'tabular-nums', minWidth: 22, textAlign: 'right' }}>{r.games.length}</span>
          </div>
          <div style={{ fontSize: '11px', color: muted }}>{span(r)}</div>
        </div>
      ))}
      {!top.length && <p style={{ fontSize: '12px', color: muted }}>No streaks for the managers selected.</p>}
      {active.length > 0 && (
        <p style={{ fontSize: '11px', color: muted, marginTop: '14px', lineHeight: 1.6 }}>
          <span style={{ letterSpacing: '0.15em', textTransform: 'uppercase', fontSize: '10px' }}>Active in {latestYear}:</span>{' '}
          {active.filter(a => a.n > 0).map(a => `${a.name} ${a.n}`).join(' · ') || 'none'}
        </p>
      )}
      <p style={{ fontSize: '11px', color: muted, marginTop: '8px' }}>
        {label} across a manager&apos;s whole career, carrying over from one season into the next. Regular-season games only. Each block is one game; hover a row for the games.
      </p>
      <Tip tip={tip} box={box} d={d} border={border} text={text} />
    </div>
  )
}
