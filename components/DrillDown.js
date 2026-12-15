'use client'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { normName } from '../lib/lineupHistory'
import { bestLineup } from '../lib/lineupWeekly'

// One detail drawer for every chart on the Graphs page. A chart calls
// useDrill().open(view) on click; views link to each other (team-season,
// manager, player, game, week, manager x NFL team) with a back button.
//   { type: 'team', id }                    a team-season (teams.id)
//   { type: 'manager', slug }
//   { type: 'player', name, pos }
//   { type: 'game', tid, week, playoff }    one team's game
//   { type: 'week', year, week }            every score that week
//   { type: 'nfl', slug, team }             manager x NFL team (draft picks)
//   { type: 'record', n, w, years }         every team that was w-(n-w) after week n
//   { type: 'seed', seed }                  every team that had that playoff seed
//   { type: 'season', year }                standings and weeks for one season
//   { type: 'slot', slot }                  every team that drafted from that 1st-round slot
//   { type: 'lwgame', year, mgr, weeks, period, playoff }  a game from the weekly-lineup file
// A team can also be given as { type: 'team', mgr: slug or name, year }.

// A recharts dot that opens a view on click: dot={<DrillDot r={3} to={payload => view} />}
export function DrillDot({ cx, cy, r = 3, fill, stroke, payload, to, active }) {
  const drill = useDrill()
  if (cx == null || cy == null || !payload) return null
  return <circle cx={cx} cy={cy} r={r} fill={active ? stroke : fill || '#fff'} stroke={stroke} strokeWidth={active ? 2 : 1} style={{ cursor: 'pointer' }} onClick={() => drill.open(to(payload))} />
}

const Ctx = createContext(null)
export const useDrill = () => useContext(Ctx) || { open: () => {} }
const NOOP = { open: () => {} }

const ordinal = n => { if (n == null) return '—'; const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]) }
const signed = (v, n = 1) => `${v > 0 ? '+' : ''}${v.toFixed(n)}`
const nflKey = t => { const u = String(t || '').toUpperCase(); return u === 'OAK' ? 'LV' : u }
const f1 = v => (v == null ? '—' : Number(v).toFixed(1))

export function DrillProvider({ data, theme, apiRef, children }) {
  const [stack, setStack] = useState([])
  const api = useMemo(() => ({ open: v => setStack(s => (s.length ? [...s, v] : [v])) }), [])
  useEffect(() => {
    if (!stack.length) return
    const onKey = e => { if (e.key === 'Escape') setStack([]) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [stack.length])
  const idx = useIndexes(data)
  if (apiRef) apiRef.current = idx ? api : NOOP
  const view = stack[stack.length - 1]
  const { d, text, muted, border, bg, effectiveMobile } = theme
  return (
    <Ctx.Provider value={idx ? api : NOOP}>
      {children}
      {view && idx && (
        <div onClick={() => setStack([])} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)', zIndex: 1000 }}>
          {/* centered pop-up, like the roster and matchup drawers */}
          <aside onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" style={{
            position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
            width: effectiveMobile ? '95vw' : 'min(680px, 92vw)', maxHeight: '85vh', overflowY: 'auto',
            background: bg, color: text, border: `1px solid ${border}`, padding: effectiveMobile ? '14px 14px 24px' : '22px 26px 32px', boxShadow: '0 12px 40px rgba(0,0,0,0.3)',
            fontFamily: "'Inter', sans-serif",
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
              <button onClick={() => setStack(s => s.slice(0, -1))} disabled={stack.length < 2} style={btn(muted, border, stack.length < 2)}>← Back</button>
              <button onClick={() => setStack([])} style={btn(muted, border)}>Close ✕</button>
            </div>
            <View view={view} idx={idx} open={api.open} t={{ d, text, muted, border, effectiveMobile, colorOf: data.colorOf }} />
          </aside>
        </div>
      )}
    </Ctx.Provider>
  )
}
const btn = (muted, border, off) => ({ background: 'transparent', border: `1px solid ${border}`, color: muted, padding: '5px 10px', fontSize: '11px', letterSpacing: '0.08em', textTransform: 'uppercase', cursor: off ? 'default' : 'pointer', opacity: off ? 0.35 : 1 })

// ---------------------------------------------------------------------------
function useIndexes(data) {
  return useMemo(() => {
    const { teams, matchups, playoffMatchups, weekly, power, picks, mgrOf, lineup, lw, rosterEntries } = data
    if (!teams?.length || !weekly?.length) return null
    const teamById = Object.fromEntries(teams.map(t => [t.id, t]))
    const teamBy = {}
    teams.forEach(t => { const y = t.season?.year; if (y) { teamBy[`${t.manager?.slug}|${y}`] = t; teamBy[`${t.manager?.name}|${y}`] = t } })
    const slugByName = Object.fromEntries(teams.map(t => [t.manager?.name, t.manager?.slug]))
    const powerById = Object.fromEntries((power || []).map(r => [r.id, r]))
    const weeklyByTid = {}
    weekly.forEach(w => (weeklyByTid[w.tid] ||= []).push(w))
    const weeklyByWeek = {}
    weekly.forEach(w => (weeklyByWeek[`${w.year}|${w.week}`] ||= []).push(w))
    // every game, both sides; playoffs deduped (2017-18 rows are doubled)
    const games = {}, seen = new Set()
    const add = (m, playoff) => {
      const h = m.home_team?.id ?? m.home_team_id, a = m.away_team?.id ?? m.away_team_id
      if (!h || !a || m.home_score == null) return
      const year = teamById[h]?.season?.year
      const k = `${year}|${m.week}|${[h, a].sort().join('|')}|${playoff}`
      if (seen.has(k)) return
      seen.add(k)
      ;(games[h] ||= []).push({ year, week: m.week, tid: h, opp: a, s: m.home_score, o: m.away_score, playoff })
      ;(games[a] ||= []).push({ year, week: m.week, tid: a, opp: h, s: m.away_score, o: m.home_score, playoff })
    }
    matchups.forEach(m => add(m, false))
    ;(playoffMatchups || []).forEach(m => add(m, true))
    Object.values(games).forEach(g => g.sort((x, y) => x.week - y.week))
    // weekly lineups 2019-2025, keyed by year|manager|NFL week
    const lwWeek = {}
    lw?.weeks.forEach(w => { lwWeek[`${w.game.year}|${w.game.mgr}|${w.week}`] = w })
    // 2026 (and any synced season): weekly stats on roster entries
    const liveByTeamWeek = {}
    ;(rosterEntries || []).forEach(e => {
      const tw = e.stats?.teamId
      if (!tw || typeof tw !== 'object') return
      Object.entries(tw).forEach(([wk, tid]) => {
        ;(liveByTeamWeek[`${tid}|${wk}`] ||= []).push({
          name: e.player?.name, pos: e.player?.position, start: !!e.stats.started?.[wk], pts: e.stats.actual?.[wk] ?? 0, proj: e.stats.proj?.[wk] ?? null,
        })
      })
    })
    const picksByMgrYear = {}, picksByPlayer = {}
    ;(picks || []).forEach(p => {
      const m = mgrOf(p.manager_name)
      const q = { ...p, slug: m?.slug, mgr: m?.name || p.manager_name }
      ;(picksByMgrYear[`${q.slug}|${p.season}`] ||= []).push(q)
      ;(picksByPlayer[normName(p.player_name)] ||= []).push(q)
    })
    const lineupByMgrYear = {}, lineupByPlayer = {}
    ;(lineup || []).forEach(l => {
      ;(lineupByMgrYear[`${l.manager}|${l.year}`] ||= []).push(l)
      ;(lineupByPlayer[`${normName(l.player)}|${l.pos}`] ||= []).push(l)
    })
    const lwYears = new Set(lw?.seasons || [])
    const rosterByTeam = {}, rosterByPlayer = {}
    ;(rosterEntries || []).forEach(e => {
      ;(rosterByTeam[e.team_id] ||= []).push(e)
      if (e.player?.name) (rosterByPlayer[`${normName(e.player.name)}|${e.player.position}`] ||= []).push(e)
    })
    return { ...data, teamById, teamBy, slugByName, powerById, weeklyByTid, weeklyByWeek, games, lwWeek, liveByTeamWeek, picksByMgrYear, picksByPlayer, lineupByMgrYear, lineupByPlayer, lwYears, rosterByTeam, rosterByPlayer }
  }, [data])
}

// ---------------------------------------------------------------------------
function View({ view, idx, open, t }) {
  switch (view.type) {
    case 'team': return <TeamView id={view.id || idx.teamBy[`${view.mgr}|${view.year}`]?.id} idx={idx} open={open} t={t} />
    case 'manager': return <ManagerView slug={view.slug || idx.slugByName[view.name]} idx={idx} open={open} t={t} />
    case 'lwgame': {
      // a game from the weekly-lineup data: { year, mgr, weeks: [nfl weeks], period, playoff }
      const tid = idx.teamBy[`${view.mgr}|${view.year}`]?.id
      const gs = (tid && idx.games[tid]) || []
      const cand = [...(view.weeks || []), view.period].filter(x => x != null)
      const g = cand.map(wk => gs.find(x => x.week === wk && !!x.playoff === !!view.playoff) || gs.find(x => x.week === wk)).find(Boolean)
      if (!g) return view.mgr ? <ManagerView slug={idx.slugByName[view.mgr]} idx={idx} open={open} t={t} /> : <p>Game not found.</p>
      return <GameView tid={tid} week={g.week} playoff={g.playoff} idx={idx} open={open} t={t} />
    }
    case 'player': return <PlayerView name={view.name} pos={view.pos} idx={idx} open={open} t={t} />
    case 'game': return <GameView {...view} idx={idx} open={open} t={t} />
    case 'week': return <WeekView year={view.year} week={view.week} idx={idx} open={open} t={t} />
    case 'nfl': return <NflView slug={view.slug} team={view.team} idx={idx} open={open} t={t} />
    case 'record': return <RecordView {...view} idx={idx} open={open} t={t} />
    case 'seed': return <SeedView seed={view.seed} idx={idx} open={open} t={t} />
    case 'season': return <SeasonView year={view.year} idx={idx} open={open} t={t} />
    case 'slot': return <SlotView slot={view.slot} idx={idx} open={open} t={t} />
    default: return null
  }
}

const H = ({ t, kicker, title, sub }) => (
  <div style={{ marginBottom: 16 }}>
    {kicker && <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: t.muted, marginBottom: 4 }}>{kicker}</p>}
    <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: t.effectiveMobile ? 24 : 28, fontWeight: 400, margin: 0 }}>{title}</h2>
    {sub && <p style={{ fontSize: 12, color: t.muted, marginTop: 4 }}>{sub}</p>}
  </div>
)
const Sec = ({ t, title, children }) => (
  <div style={{ marginTop: 22 }}>
    <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: t.muted, marginBottom: 8, borderBottom: `1px solid ${t.border}`, paddingBottom: 6 }}>{title}</p>
    {children}
  </div>
)
const Tiles = ({ t, items }) => (
  <div style={{ display: 'grid', gridTemplateColumns: `repeat(${t.effectiveMobile ? 2 : 3}, 1fr)`, gap: 6 }}>
    {items.filter(Boolean).map(([k, v, s]) => (
      <div key={k} style={{ border: `1px solid ${t.border}`, padding: '8px 10px' }}>
        <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: t.muted }}>{k}</div>
        <div style={{ fontSize: 18, marginTop: 2 }}>{v}</div>
        {s && <div style={{ fontSize: 11, color: t.muted }}>{s}</div>}
      </div>
    ))}
  </div>
)
const Link = ({ onClick, children, t, color }) => (
  <button onClick={onClick} style={{ background: 'none', border: 'none', padding: 0, color: color || t.text, cursor: 'pointer', font: 'inherit', textAlign: 'left', textDecoration: 'underline', textDecorationColor: t.border, textUnderlineOffset: 3 }}>{children}</button>
)
const Dot = ({ c }) => <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: c, marginRight: 6 }} />
const Table = ({ t, head, rows, align }) => (
  <div style={{ overflowX: 'auto' }}>
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
      <thead><tr>{head.map((h, i) => <th key={i} style={{ textAlign: align?.[i] || 'left', fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: t.muted, fontWeight: 500, padding: '4px 6px', borderBottom: `1px solid ${t.border}`, whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((c, i) => <td key={i} style={{ textAlign: align?.[i] || 'left', padding: '5px 6px', borderBottom: `1px solid ${t.border}`, fontVariantNumeric: 'tabular-nums', whiteSpace: i === 0 ? 'nowrap' : undefined }}>{c}</td>)}</tr>)}</tbody>
    </table>
  </div>
)
const good = t => (t.d ? '#4fbf7a' : '#1f8a4c'), bad = t => (t.d ? '#ef6b5e' : '#c0392b')
const mgrLink = (idx, open, t, slug, name) => <><Dot c={t.colorOf(slug)} /><Link t={t} onClick={() => open({ type: 'manager', slug })}>{name}</Link></>
const teamName = t => `${t.manager?.name || t.team_name} ${t.season?.year}`

// ---- Team-season
function TeamView({ id, idx, open, t }) {
  const tm = idx.teamById[id]
  if (!tm) return <p>Team not found.</p>
  const year = tm.season?.year, slug = tm.manager?.slug, name = tm.manager?.name
  const p = idx.powerById[id]
  const wk = idx.weeklyByTid[id] || []
  const games = idx.games[id] || []
  const seed = tm.playoff_seed
  const maxS = Math.max(1, ...games.map(g => Math.max(g.s, g.o)))
  const picks = (idx.picksByMgrYear[`${slug}|${year}`] || []).slice().sort((a, b) => a.round - b.round)
  const lineup = (idx.lineupByMgrYear[`${name}|${year}`] || []).slice().sort((a, b) => b.startedPts - a.startedPts)
  const roster = (idx.rosterByTeam[id] || []).slice()
  const live = roster.some(e => e.stats?.teamId)
  const livePlayers = live ? roster.map(e => {
    const st = e.stats || {}, wks = Object.keys(st.actual || {}).filter(w => st.started?.[w] && st.teamId?.[w] === id)
    return { name: e.player?.name, pos: e.player?.position, pts: wks.reduce((a, w) => a + (st.actual[w] || 0), 0), n: wks.length }
  }).filter(x => x.n).sort((a, b) => b.pts - a.pts) : []
  const top = lineup.length ? lineup.slice(0, 12).map(l => [l.player, l.pos, `${l.startedPts.toFixed(1)}`, `${l.starts}`, l.starts ? (l.startedPts / l.starts).toFixed(1) : '—'])
    : livePlayers.length ? livePlayers.slice(0, 12).map(l => [l.name, l.pos, l.pts.toFixed(1), `${l.n}`, (l.pts / l.n).toFixed(1)])
      : roster.sort((a, b) => (b.fpts || 0) - (a.fpts || 0)).slice(0, 12).map(e => [e.player?.name, e.player?.position, f1(e.fpts), '—', f1(e.avg_pts)])
  const W = 560, BH = 90, bw = Math.max(8, Math.min(30, (W - 20) / Math.max(1, games.length) - 4))
  return (
    <>
      <H t={t} kicker={`${year} season`} title={<>{name} {tm.playoff_result === 'Champion' ? '🏆' : ''}</>} sub={`${tm.team_name || ''}${tm.playoff_result ? ` · ${tm.playoff_result}` : tm.final_standing ? ` · finished ${ordinal(tm.final_standing)}` : ''}`} />
      <Tiles t={t} items={[
        ['Record', `${tm.wins}-${tm.losses}`, seed ? `${ordinal(seed)} seed` : null],
        ['Points for', f1(tm.points_for), p ? `${f1(p.ppg)} a game` : null],
        ['Points against', f1(tm.points_against), null],
        p && ['Power score', p.score.toFixed(1), `#${p.rank} of ${p.of} all-time`],
        p && ['PPG vs. league', `${signed(p.ppgVs)}%`, `league ${f1(p.lgPpg)}`],
        p && ['All-play', `${p.ap.toFixed(1)}%`, 'vs. every team every week'],
      ]} />
      <Sec t={t} title="Every game (click one for the lineups)">
        <svg viewBox={`0 0 ${W} ${BH + 34}`} style={{ width: '100%' }}>
          {games.map((g, i) => {
            const x = 10 + i * (bw + 4), h = g.s / maxS * BH, oh = g.o / maxS * BH, win = g.s > g.o
            return (
              <g key={i} style={{ cursor: 'pointer' }} onClick={() => open({ type: 'game', tid: id, week: g.week, playoff: g.playoff })}>
                <rect x={x} y={BH - oh + 4} width={bw} height={oh} fill={t.muted} opacity={0.18} rx={2} />
                <rect x={x + bw * 0.2} y={BH - h + 4} width={bw * 0.6} height={h} fill={win ? good(t) : bad(t)} rx={2}><title>{`Week ${g.week}${g.playoff ? ' (playoffs)' : ''}: ${g.s.toFixed(1)}–${g.o.toFixed(1)} vs ${idx.teamById[g.opp]?.manager?.name}`}</title></rect>
                <text x={x + bw / 2} y={BH + 18} textAnchor="middle" fontSize={9} fill={t.muted}>{g.playoff ? 'P' : g.week}</text>
              </g>
            )
          })}
        </svg>
        <p style={{ fontSize: 11, color: t.muted }}>Colored bar = this team ({'green win, red loss'}); gray = opponent. P = playoff game.</p>
      </Sec>
      {wk.length > 0 && (
        <Sec t={t} title="Week by week">
          <Table t={t} head={['Wk', 'Opponent', 'Score', 'Lg rank', 'All-play']} align={['left', 'left', 'right', 'right', 'right']}
            rows={games.map(g => {
              const w = wk.find(x => x.week === g.week && !g.playoff)
              const opp = idx.teamById[g.opp]
              return [g.playoff ? `P${g.week}` : g.week, opp ? <Link t={t} onClick={() => open({ type: 'team', id: g.opp })}>{opp.manager?.name}</Link> : '—',
                <Link t={t} color={g.s > g.o ? good(t) : bad(t)} onClick={() => open({ type: 'game', tid: id, week: g.week, playoff: g.playoff })}>{g.s.toFixed(1)}–{g.o.toFixed(1)}</Link>,
                w ? <Link t={t} onClick={() => open({ type: 'week', year, week: g.week })}>{ordinal(w.rank)} of {w.n}</Link> : '—', w ? `${Math.round(w.ap * (w.n - 1))}-${w.n - 1 - Math.round(w.ap * (w.n - 1))}` : '—']
            })} />
        </Sec>
      )}
      <Sec t={t} title={lineup.length ? 'Top players (started points, regular season)' : livePlayers.length ? 'Top players (started points so far)' : 'Top players (season points, end-of-season roster)'}>
        <Table t={t} head={['Player', 'Pos', 'Pts', 'Starts', 'Per start']} align={['left', 'left', 'right', 'right', 'right']}
          rows={top.map(([n, pos, ...rest]) => [<Link t={t} onClick={() => open({ type: 'player', name: n, pos })}>{n}</Link>, pos, ...rest])} />
      </Sec>
      {picks.length > 0 && (
        <Sec t={t} title="Draft">
          <Table t={t} head={['Pick', 'Player', 'Pos', 'NFL']}
            rows={picks.map(p => [`${p.round}.${String(p.pick_in_round).padStart(2, '0')}`, <Link t={t} onClick={() => open({ type: 'player', name: p.player_name, pos: p.position })}>{p.player_name}</Link>, p.position, p.nfl_team || '—'])} />
        </Sec>
      )}
      <p style={{ marginTop: 18, fontSize: 12 }}>{mgrLink(idx, open, t, slug, `All of ${name}'s seasons →`)}</p>
    </>
  )
}

// ---- Manager career
function ManagerView({ slug, idx, open, t }) {
  const seasons = idx.teams.filter(x => x.manager?.slug === slug).sort((a, b) => a.season.year - b.season.year)
  if (!seasons.length) return <p>Manager not found.</p>
  const name = seasons[0].manager.name
  const pw = seasons.map(s => idx.powerById[s.id]).filter(Boolean)
  const titles = seasons.filter(s => s.playoff_result === 'Champion').length
  const playoffs = seasons.filter(s => s.made_playoffs).length
  const W = seasons.reduce((a, s) => a + (s.wins || 0), 0), L = seasons.reduce((a, s) => a + (s.losses || 0), 0)
  const best = pw.slice().sort((a, b) => b.score - a.score)[0], worst = pw.slice().sort((a, b) => a.score - b.score)[0]
  const h2h = {}
  seasons.forEach(s => (idx.games[s.id] || []).forEach(g => {
    const o = idx.teamById[g.opp]?.manager
    if (!o) return
    const r = (h2h[o.slug] ||= { slug: o.slug, name: o.name, w: 0, l: 0, pf: 0, pa: 0 })
    if (g.s > g.o) r.w++; else if (g.s < g.o) r.l++
    r.pf += g.s; r.pa += g.o
  }))
  const players = {}
  ;(idx.lineup || []).filter(l => l.manager === name).forEach(l => { const k = `${l.player}|${l.pos}`; const p = (players[k] ||= { name: l.player, pos: l.pos, pts: 0, n: 0, yrs: new Set() }); p.pts += l.startedPts; p.n += l.starts; p.yrs.add(l.year) })
  const drafted = {}
  Object.entries(idx.picksByMgrYear).filter(([k]) => k.startsWith(`${slug}|`)).forEach(([, ps]) => ps.forEach(p => { (drafted[p.player_name] ||= []).push(p) }))
  const crushes = Object.entries(drafted).filter(([, v]) => v.length > 1).sort((a, b) => b[1].length - a[1].length).slice(0, 6)
  return (
    <>
      <H t={t} kicker="Manager" title={<><Dot c={t.colorOf(slug)} />{name}</>} sub={`${seasons.length} seasons · ${seasons[0].season.year}–${seasons[seasons.length - 1].season.year}`} />
      <Tiles t={t} items={[
        ['Titles', `${titles}${titles ? ' 🏆' : ''}`, null],
        ['Playoffs', `${playoffs} of ${seasons.length}`, null],
        ['Record', `${W}-${L}`, `${(W / Math.max(1, W + L) * 100).toFixed(1)}%`],
        pw.length && ['Avg power score', (pw.reduce((a, r) => a + r.score, 0) / pw.length).toFixed(1), '50 = average team-season'],
        best && ['Best season', `${best.year}`, `power ${best.score.toFixed(1)}`],
        worst && ['Worst season', `${worst.year}`, `power ${worst.score.toFixed(1)}`],
      ]} />
      <Sec t={t} title="Every season (click for the team)">
        <Table t={t} head={['Year', 'Record', 'Finish', 'Power', 'PPG vs lg', 'All-play']} align={['left', 'left', 'left', 'right', 'right', 'right']}
          rows={seasons.slice().reverse().map(s => { const p = idx.powerById[s.id]; return [
            <Link t={t} onClick={() => open({ type: 'team', id: s.id })}>{s.season.year}</Link>, `${s.wins}-${s.losses}`, `${s.playoff_result || (s.final_standing ? ordinal(s.final_standing) : 'in progress')}${s.playoff_result === 'Champion' ? ' 🏆' : ''}`,
            p ? p.score.toFixed(1) : '—', p ? `${signed(p.ppgVs)}%` : '—', p ? `${p.ap.toFixed(1)}%` : '—'] })} />
      </Sec>
      <Sec t={t} title="Head to head (regular season + playoffs)">
        <Table t={t} head={['Opponent', 'W-L', 'Win %', 'Avg score']} align={['left', 'left', 'right', 'right']}
          rows={Object.values(h2h).sort((a, b) => b.w / (b.w + b.l || 1) - a.w / (a.w + a.l || 1)).map(r => [mgrLink(idx, open, t, r.slug, r.name), `${r.w}-${r.l}`, `${(r.w / Math.max(1, r.w + r.l) * 100).toFixed(0)}%`, `${(r.pf / (r.w + r.l || 1)).toFixed(1)}–${(r.pa / (r.w + r.l || 1)).toFixed(1)}`])} />
      </Sec>
      {Object.keys(players).length > 0 && (
        <Sec t={t} title="Most started points (2019 on)">
          <Table t={t} head={['Player', 'Pos', 'Pts', 'Starts', 'Seasons']} align={['left', 'left', 'right', 'right', 'left']}
            rows={Object.values(players).sort((a, b) => b.pts - a.pts).slice(0, 10).map(p => [<Link t={t} onClick={() => open({ type: 'player', name: p.name, pos: p.pos })}>{p.name}</Link>, p.pos, p.pts.toFixed(0), p.n, [...p.yrs].sort().join(', ')])} />
        </Sec>
      )}
      {crushes.length > 0 && (
        <Sec t={t} title="Drafted most often">
          <Table t={t} head={['Player', 'Times', 'Picks']}
            rows={crushes.map(([n, ps]) => [<Link t={t} onClick={() => open({ type: 'player', name: n, pos: ps[0].position })}>{n}</Link>, ps.length, ps.sort((a, b) => a.season - b.season).map(p => `${p.season} R${p.round}`).join(', ')])} />
        </Sec>
      )}
    </>
  )
}

// ---- Player
function PlayerView({ name, pos, idx, open, t }) {
  const key = `${normName(name)}|${pos}`
  const lineRows = idx.lineupByPlayer[key] || []
  const ros = idx.rosterByPlayer[key] || []
  const picks = (idx.picksByPlayer[normName(name)] || []).filter(p => !pos || !p.position || p.position === pos).sort((a, b) => a.season - b.season)
  const seasons = []
  lineRows.forEach(l => seasons.push({ year: l.year, mgr: l.manager, slug: idx.slugByName[l.manager], pts: l.startedPts, n: l.starts, bench: l.benchPts, weeks: l.weeks, src: 'lineups' }))
  ros.forEach(e => {
    const tm = idx.teamById[e.team_id], y = tm?.season?.year
    if (!y || idx.lwYears.has(y)) return
    const st = e.stats || {}
    if (st.teamId && typeof st.teamId === 'object') {
      const wks = Object.keys(st.actual || {}).filter(w => st.teamId[w] === e.team_id)
      const sw = wks.filter(w => st.started?.[w])
      seasons.push({ year: y, mgr: tm.manager?.name, slug: tm.manager?.slug, pts: sw.reduce((a, w) => a + (st.actual[w] || 0), 0), n: sw.length, bench: wks.filter(w => !st.started?.[w]).reduce((a, w) => a + (st.actual[w] || 0), 0), weeks: wks.length, src: 'live' })
    } else seasons.push({ year: y, mgr: tm.manager?.name, slug: tm.manager?.slug, pts: e.fpts, n: null, avg: e.avg_pts, src: 'roster' })
  })
  seasons.sort((a, b) => a.year - b.year)
  const best = []
  idx.lw?.games.forEach(g => g.weeks.forEach(w => w.players.forEach(p => { if (p.start && normName(p.name) === normName(name) && p.pos === pos) best.push({ g, w, p }) })))
  best.sort((a, b) => b.p.pts - a.p.pts)
  const started = seasons.filter(s => s.src !== 'roster')
  const tot = started.reduce((a, s) => a + (s.pts || 0), 0), n = started.reduce((a, s) => a + (s.n || 0), 0)
  const tidOf = (mgr, year) => idx.teamBy[`${mgr}|${year}`]?.id
  return (
    <>
      <H t={t} kicker={pos} title={name} sub={`${seasons.length} season${seasons.length === 1 ? '' : 's'} on a league roster · drafted ${picks.length} time${picks.length === 1 ? '' : 's'}`} />
      <Tiles t={t} items={[
        ['Started points', n ? tot.toFixed(0) : '—', n ? `${n} starts, 2019 on` : 'no weekly lineups'],
        ['Per start', n ? (tot / n).toFixed(1) : '—', null],
        ['Managers', `${new Set(seasons.map(s => s.mgr)).size}`, [...new Set(seasons.map(s => s.mgr))].join(', ')],
      ]} />
      <Sec t={t} title="Season by season">
        <Table t={t} head={['Year', 'Manager', 'Started pts', 'Starts', 'Per start', 'Bench pts']} align={['left', 'left', 'right', 'right', 'right', 'right']}
          rows={seasons.map(s => [
            tidOf(s.mgr, s.year) ? <Link t={t} onClick={() => open({ type: 'team', id: tidOf(s.mgr, s.year) })}>{s.year}</Link> : s.year,
            s.slug ? mgrLink(idx, open, t, s.slug, s.mgr) : s.mgr,
            s.src === 'roster' ? `${f1(s.pts)}*` : f1(s.pts), s.n ?? '—', s.n ? (s.pts / s.n).toFixed(1) : s.avg ? `${f1(s.avg)}*` : '—', s.bench != null ? f1(s.bench) : '—'])} />
        {seasons.some(s => s.src === 'roster') && <p style={{ fontSize: 11, color: t.muted, marginTop: 6 }}>* 2017–18: his full NFL season on the roster he ended the year on; ESPN keeps no weekly lineups that far back.</p>}
      </Sec>
      {picks.length > 0 && (
        <Sec t={t} title="Draft history">
          <Table t={t} head={['Year', 'Pick', 'By', 'NFL team']}
            rows={picks.map(p => [p.season, `${p.round}.${String(p.pick_in_round).padStart(2, '0')}`, p.slug ? mgrLink(idx, open, t, p.slug, p.mgr) : p.mgr, p.nfl_team || '—'])} />
        </Sec>
      )}
      {best.length > 0 && (
        <Sec t={t} title="Best started weeks">
          <Table t={t} head={['Week', 'For', 'Pts', 'Proj', 'Result']} align={['left', 'left', 'right', 'right', 'left']}
            rows={best.slice(0, 8).map(({ g, w, p }) => {
              const tid = tidOf(g.mgr, g.year)
              return [tid ? <Link t={t} onClick={() => open({ type: 'game', tid, week: w.week, playoff: g.type !== 'REGULAR' })}>{g.year} wk {w.week}</Link> : `${g.year} wk ${w.week}`, g.mgr, p.pts.toFixed(1), p.proj != null ? p.proj.toFixed(1) : '—', g.result === 1 ? 'won' : g.result === 0 ? 'lost' : '—']
            })} />
        </Sec>
      )}
    </>
  )
}

// ---- One game: both lineups
function lineupFor(idx, tid, week) {
  const tm = idx.teamById[tid], y = tm?.season?.year
  const w = idx.lwWeek[`${y}|${tm?.manager?.name}|${week}`]
  if (w) return { players: w.players, cfg: idx.lw.slots[y], weeks: w.game.weeks.length > 1 ? w.game.weeks : null }
  const live = idx.liveByTeamWeek[`${tid}|${week}`]
  if (live) return { players: live.map(p => ({ ...p, slot: p.start ? p.pos : 'Bench' })), cfg: null }
  return null
}
function LineupCol({ t, idx, open, tid, week }) {
  const lu = lineupFor(idx, tid, week)
  if (!lu) return <p style={{ fontSize: 12, color: t.muted }}>No lineup on file for this week (ESPN keeps none before 2019).</p>
  const order = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'D/ST', 'K']
  const starters = lu.players.filter(p => p.start).sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot))
  const bench = lu.players.filter(p => !p.start).sort((a, b) => b.pts - a.pts)
  const best = lu.cfg ? bestLineup(lu.players, lu.cfg) : null
  const scored = starters.reduce((a, p) => a + p.pts, 0)
  const row = (p, dim) => (
    <div key={p.name + p.slot} style={{ display: 'grid', gridTemplateColumns: '38px 1fr 40px', gap: 4, fontSize: 12, padding: '3px 0', borderBottom: `1px solid ${t.border}`, opacity: dim ? 0.7 : 1 }}>
      <span style={{ color: t.muted }}>{p.slot === 'Bench' ? 'BN' : p.slot}</span>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><Link t={t} onClick={() => open({ type: 'player', name: p.name, pos: p.pos })}>{p.name}</Link>{best && !p.start && best.picks.includes(p) ? <span style={{ color: good(t) }}> ↑</span> : ''}</span>
      <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{p.pts.toFixed(1)}</span>
    </div>
  )
  return (
    <div>
      {starters.map(p => row(p))}
      <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: t.muted, margin: '8px 0 2px' }}>Bench</div>
      {bench.map(p => row(p, true))}
      {best && <p style={{ fontSize: 11, color: t.muted, marginTop: 6 }}>Best possible lineup: {best.pts.toFixed(1)} ({(scored / best.pts * 100).toFixed(0)}% used). ↑ = belonged in it.</p>}
    </div>
  )
}
function GameView({ tid, week, playoff, idx, open, t }) {
  const g = (idx.games[tid] || []).find(x => x.week === week && !!x.playoff === !!playoff) || (idx.games[tid] || []).find(x => x.week === week)
  const tm = idx.teamById[tid], op = g && idx.teamById[g.opp]
  if (!g || !tm) return <p>Game not found.</p>
  const w = (idx.weeklyByTid[tid] || []).find(x => x.week === week)
  const two = tm.season.year <= 2020 && playoff
  const weeks = two ? [week, week + 1] : [week]
  return (
    <>
      <H t={t} kicker={`${tm.season.year} · ${playoff ? 'playoffs, ' : ''}week ${week}${two ? `–${week + 1}` : ''}`}
        title={<><span style={{ color: g.s > g.o ? good(t) : bad(t) }}>{g.s.toFixed(1)}</span> – {g.o.toFixed(1)}</>}
        sub={<>{mgrLink(idx, open, t, tm.manager.slug, tm.manager.name)} {g.s > g.o ? 'beat' : 'lost to'} {mgrLink(idx, open, t, op.manager.slug, op.manager.name)}</>} />
      {w && <Tiles t={t} items={[
        ['League rank', <Link t={t} onClick={() => open({ type: 'week', year: tm.season.year, week })}>{ordinal(w.rank)} of {w.n}</Link>, 'click for every score'],
        ['All-play that week', `${Math.round(w.ap * (w.n - 1))}-${w.n - 1 - Math.round(w.ap * (w.n - 1))}`, null],
        ['vs. week average', `${signed(w.vs)}%`, null],
      ]} />}
      {weeks.map(wk => (
        <Sec key={wk} t={t} title={`Lineups${two ? `, week ${wk}` : ''}`}>
          <div style={{ display: 'grid', gridTemplateColumns: t.effectiveMobile ? '1fr' : '1fr 1fr', gap: 18 }}>
            <div><p style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}><Link t={t} onClick={() => open({ type: 'team', id: tid })}>{teamName(tm)}</Link></p><LineupCol t={t} idx={idx} open={open} tid={tid} week={wk} /></div>
            <div><p style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}><Link t={t} onClick={() => open({ type: 'team', id: g.opp })}>{teamName(op)}</Link></p><LineupCol t={t} idx={idx} open={open} tid={g.opp} week={wk} /></div>
          </div>
        </Sec>
      ))}
    </>
  )
}

// ---- Whole league, one week
function WeekView({ year, week, idx, open, t }) {
  const rows = (idx.weeklyByWeek[`${year}|${week}`] || []).slice().sort((a, b) => b.s - a.s)
  if (!rows.length) return <p>No games that week.</p>
  const avg = rows.reduce((a, r) => a + r.s, 0) / rows.length
  return (
    <>
      <H t={t} kicker={`${year}`} title={`Week ${week}`} sub={`League average ${avg.toFixed(1)} · high ${rows[0].s.toFixed(1)} · low ${rows[rows.length - 1].s.toFixed(1)}`} />
      <Table t={t} head={['#', 'Team', 'Score', 'Opp', 'Result', 'vs avg']} align={['left', 'left', 'right', 'right', 'left', 'right']}
        rows={rows.map((r, i) => [i + 1, mgrLink(idx, open, t, r.slug, r.mgr), <Link t={t} onClick={() => open({ type: 'game', tid: r.tid, week })}>{r.s.toFixed(1)}</Link>, r.o.toFixed(1), <span style={{ color: r.win ? good(t) : bad(t) }}>{r.win ? 'W' : 'L'}</span>, `${signed(r.vs)}%`])} />
    </>
  )
}

// ---- Manager x NFL team (draft picks)
function NflView({ slug, team, idx, open, t }) {
  const all = idx.picks || []
  const mine = all.filter(p => idx.mgrOf(p.manager_name)?.slug === slug)
  const name = idx.mgrOf(mine[0]?.manager_name)?.name || slug
  const at = p => nflKey(p.nfl_team) === team
  const hits = mine.filter(at).sort((a, b) => a.season - b.season || a.round - b.round)
  const lgShare = all.filter(at).length / Math.max(1, all.filter(p => p.nfl_team).length)
  const exp = mine.filter(p => p.nfl_team).length * lgShare
  const byMgr = {}
  all.filter(at).forEach(p => { const m = idx.mgrOf(p.manager_name); if (m) { const r = (byMgr[m.slug] ||= { slug: m.slug, name: m.name, n: 0, tot: 0 }); r.n++ } })
  all.forEach(p => { const m = idx.mgrOf(p.manager_name); if (m && byMgr[m.slug]) byMgr[m.slug].tot++ })
  const cmp = Object.values(byMgr).map(r => ({ ...r, rate: r.n / r.tot * 100 })).sort((a, b) => b.rate - a.rate)
  const maxRate = Math.max(...cmp.map(r => r.rate), 0.1)
  const myTeams = {}
  mine.filter(p => p.nfl_team).forEach(p => { myTeams[nflKey(p.nfl_team)] = (myTeams[nflKey(p.nfl_team)] || 0) + 1 })
  const posMix = {}
  hits.forEach(p => { posMix[p.position] = (posMix[p.position] || 0) + 1 })
  const started = p => {
    const rows = idx.lineupByPlayer[`${normName(p.player_name)}|${p.position}`] || []
    const r = rows.find(l => l.year === p.season && idx.slugByName[l.manager] === slug)
    return r ? `${r.startedPts.toFixed(0)} (${r.starts})` : p.season >= 2019 && p.season <= 2025 ? '0' : '—'
  }
  return (
    <>
      <H t={t} kicker="Manager × NFL team" title={<><Dot c={t.colorOf(slug)} />{name} × {team}</>} sub={`${hits.length} pick${hits.length === 1 ? '' : 's'} vs. ${exp.toFixed(1)} expected at the league's rate (${exp ? (hits.length / exp).toFixed(1) : '—'}x)`} />
      <Tiles t={t} items={[
        ['Picks', hits.length, `of ${mine.length} total`],
        ['Avg round', hits.length ? (hits.reduce((a, p) => a + p.round, 0) / hits.length).toFixed(1) : '—', null],
        ['Positions', Object.entries(posMix).map(([k, v]) => `${v} ${k}`).join(', ') || '—', null],
      ]} />
      <Sec t={t} title="Every pick (started points that season, with this manager)">
        <Table t={t} head={['Year', 'Pick', 'Player', 'Pos', 'Started (starts)']} align={['left', 'left', 'left', 'left', 'right']}
          rows={hits.map(p => [
            idx.teamBy[`${slug}|${p.season}`] ? <Link t={t} onClick={() => open({ type: 'team', id: idx.teamBy[`${slug}|${p.season}`].id })}>{p.season}</Link> : p.season,
            `${p.round}.${String(p.pick_in_round).padStart(2, '0')}`, <Link t={t} onClick={() => open({ type: 'player', name: p.player_name, pos: p.position })}>{p.player_name}</Link>, p.position, started(p)])} />
        <p style={{ fontSize: 11, color: t.muted, marginTop: 6 }}>Started points exist for 2019–2025 (weekly lineups).</p>
      </Sec>
      <Sec t={t} title={`Who drafts ${team} the most (share of each manager's picks)`}>
        {cmp.map(r => (
          <div key={r.slug} style={{ display: 'grid', gridTemplateColumns: '110px 1fr 70px', gap: 8, alignItems: 'center', padding: '3px 0', fontSize: 12 }}>
            <span>{r.slug === slug ? <b>{r.name}</b> : <Link t={t} onClick={() => open({ type: 'nfl', slug: r.slug, team })}>{r.name}</Link>}</span>
            <div style={{ height: 10, background: t.d ? 'rgba(255,255,255,0.07)' : 'rgba(13,33,82,0.08)' }}><div style={{ width: `${r.rate / maxRate * 100}%`, height: '100%', background: t.colorOf(r.slug), borderRadius: '0 4px 4px 0' }} /></div>
            <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.rate.toFixed(1)}% ({r.n})</span>
          </div>
        ))}
      </Sec>
      <Sec t={t} title={`${name}'s most-drafted NFL teams`}>
        <p style={{ fontSize: 12, lineHeight: 1.8 }}>
          {Object.entries(myTeams).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v], i) => (
            <span key={k}>{i ? ' · ' : ''}{k === team ? <b>{k} {v}</b> : <Link t={t} onClick={() => open({ type: 'nfl', slug, team: k })}>{k} {v}</Link>}</span>
          ))}
        </p>
      </Sec>
    </>
  )
}

const outcome = tm => tm.playoff_result || (tm.made_playoffs ? 'Playoffs' : tm.final_standing ? `Missed (${ordinal(tm.final_standing)})` : 'In progress')
const outColor = (t, tm) => (tm.playoff_result === 'Champion' ? (t.d ? '#d28e05' : '#b07800') : tm.made_playoffs ? good(t) : tm.final_standing ? bad(t) : t.muted)

// ---- Everyone who had a given record after a given week
function RecordView({ n, w, years, idx, open, t }) {
  const rows = []
  Object.entries(idx.weeklyByTid).forEach(([tid, gs]) => {
    const tm = idx.teamById[tid]
    if (!tm) return
    const sorted = gs.slice().sort((a, b) => a.week - b.week)
    if (sorted.length < n) return
    const wins = sorted.slice(0, n).filter(g => g.win).length
    if (wins !== w) return
    const fin = tm.final_standing != null
    if (fin && years && !years.includes(tm.season.year)) return
    rows.push({ tm, rest: sorted.slice(n), fin })
  })
  rows.sort((a, b) => (b.tm.playoff_result === 'Champion') - (a.tm.playoff_result === 'Champion') || !!b.tm.made_playoffs - !!a.tm.made_playoffs || b.tm.season.year - a.tm.season.year)
  const done = rows.filter(r => r.fin)
  const po = done.filter(r => r.tm.made_playoffs).length, ch = done.filter(r => r.tm.playoff_result === 'Champion').length
  return (
    <>
      <H t={t} kicker="Comeback odds" title={`${w}-${n - w} after week ${n}`} sub={`${done.length} finished team-season${done.length === 1 ? '' : 's'}${years ? ' (seasons in the chart\'s era)' : ''}`} />
      <Tiles t={t} items={[
        ['Made playoffs', done.length ? `${po} of ${done.length}` : '—', done.length ? `${Math.round(po / done.length * 100)}%` : null],
        ['Won the title', done.length ? `${ch}` : '—', done.length ? `${Math.round(ch / done.length * 100)}%` : null],
        ['This season', `${rows.length - done.length}`, 'teams at this record now'],
      ]} />
      <Sec t={t} title="Every team at this record">
        <Table t={t} head={['Team', 'Final record', 'Rest of season', 'Outcome']}
          rows={rows.map(({ tm, rest }) => [
            <><Dot c={t.colorOf(tm.manager?.slug)} /><Link t={t} onClick={() => open({ type: 'team', id: tm.id })}>{teamName(tm)}</Link></>,
            `${tm.wins}-${tm.losses}`, `${rest.filter(g => g.win).length}-${rest.filter(g => !g.win).length}`,
            <span style={{ color: outColor(t, tm) }}>{outcome(tm)}{tm.playoff_result === 'Champion' ? ' 🏆' : ''}</span>])} />
      </Sec>
    </>
  )
}

// ---- One whole season
function SeasonView({ year, idx, open, t }) {
  const tms = idx.teams.filter(x => x.season?.year === year)
  if (!tms.length) return <p>Season not found.</p>
  const rows = tms.map(tm => {
    const sc = (idx.weeklyByTid[tm.id] || []).map(w => w.s)
    const ppg = sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : 0
    const sd = sc.length ? Math.sqrt(sc.reduce((a, b) => a + (b - ppg) ** 2, 0) / sc.length) : 0
    return { tm, ppg, sd, n: sc.length }
  }).sort((a, b) => (a.tm.final_standing ?? 99) - (b.tm.final_standing ?? 99) || b.tm.wins - a.tm.wins)
  const all = tms.flatMap(tm => idx.weeklyByTid[tm.id] || [])
  const avg = all.length ? all.reduce((a, w) => a + w.s, 0) / all.length : 0
  const hi = all.slice().sort((a, b) => b.s - a.s)[0]
  const weeks = [...new Set(all.map(w => w.week))].sort((a, b) => a - b)
  const champ = tms.find(x => x.playoff_result === 'Champion')
  return (
    <>
      <H t={t} kicker="Season" title={String(year)} sub={`${tms.length} teams · ${weeks.length} regular-season weeks played`} />
      <Tiles t={t} items={[
        ['Champion', champ ? <Link t={t} onClick={() => open({ type: 'team', id: champ.id })}>{champ.manager?.name}</Link> : '—', null],
        ['League PPG', avg.toFixed(1), null],
        hi && ['High week', hi.s.toFixed(1), `${idx.teamById[hi.tid]?.manager?.name}, wk ${hi.week}`],
      ]} />
      <Sec t={t} title="Standings">
        <Table t={t} head={['Team', 'Record', 'PPG', 'Std dev', 'Power', 'Finish']} align={['left', 'left', 'right', 'right', 'right', 'left']}
          rows={rows.map(({ tm, ppg, sd }) => [
            <><Dot c={t.colorOf(tm.manager?.slug)} /><Link t={t} onClick={() => open({ type: 'team', id: tm.id })}>{tm.manager?.name}</Link></>,
            `${tm.wins}-${tm.losses}`, ppg.toFixed(1), sd.toFixed(1), idx.powerById[tm.id] ? idx.powerById[tm.id].score.toFixed(1) : '—',
            <span style={{ color: outColor(t, tm) }}>{outcome(tm)}{tm.playoff_result === 'Champion' ? ' 🏆' : ''}</span>])} />
      </Sec>
      <Sec t={t} title="Weeks">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {weeks.map(w => <button key={w} onClick={() => open({ type: 'week', year, week: w })} style={btn(t.muted, t.border)}>Wk {w}</button>)}
        </div>
      </Sec>
    </>
  )
}

// ---- Every team that drafted from one first-round slot
function SlotView({ slot, idx, open, t }) {
  const rows = []
  Object.entries(idx.picksByMgrYear).forEach(([k, ps]) => {
    const r1 = ps.find(p => p.round === 1 && p.pick_in_round === slot)
    if (!r1) return
    const tm = idx.teamBy[k]
    if (tm) rows.push({ tm, p: r1 })
  })
  rows.sort((a, b) => b.tm.season.year - a.tm.season.year)
  const done = rows.filter(r => r.tm.final_standing != null)
  return (
    <>
      <H t={t} kicker="Draft slot" title={`Pick ${slot}`} sub={`${rows.length} team-seasons drafted from this slot`} />
      <Tiles t={t} items={[
        ['Avg finish', done.length ? (done.reduce((a, r) => a + r.tm.final_standing, 0) / done.length).toFixed(1) : '—', null],
        ['Titles', rows.filter(r => r.tm.playoff_result === 'Champion').length, null],
        ['Playoffs', `${rows.filter(r => r.tm.made_playoffs).length} / ${rows.length}`, null],
      ]} />
      <Sec t={t} title="Every one">
        <Table t={t} head={['Team', 'First pick', 'Record', 'Finish']} align={['left', 'left', 'left', 'left']}
          rows={rows.map(({ tm, p }) => [
            <><Dot c={t.colorOf(tm.manager?.slug)} /><Link t={t} onClick={() => open({ type: 'team', id: tm.id })}>{teamName(tm)}</Link></>,
            <Link t={t} onClick={() => open({ type: 'player', name: p.player_name, pos: p.position })}>{p.player_name}</Link>,
            `${tm.wins}-${tm.losses}`,
            <span style={{ color: outColor(t, tm) }}>{outcome(tm)}{tm.playoff_result === 'Champion' ? ' 🏆' : ''}</span>])} />
      </Sec>
    </>
  )
}

// ---- Everyone who held a playoff seed
function SeedView({ seed, idx, open, t }) {
  const rows = idx.teams.filter(x => x.playoff_seed === seed && x.made_playoffs && x.final_standing != null).sort((a, b) => b.season.year - a.season.year)
  return (
    <>
      <H t={t} kicker="Playoff seed" title={`${ordinal(seed)} seeds`} sub={`${rows.length} team-seasons`} />
      <Tiles t={t} items={[
        ['Titles', rows.filter(r => r.playoff_result === 'Champion').length, null],
        ['Finals', rows.filter(r => r.playoff_result === 'Champion' || r.playoff_result === 'Runner Up').length, null],
        ['Avg finish', rows.length ? (rows.reduce((a, r) => a + r.final_standing, 0) / rows.length).toFixed(1) : '—', null],
      ]} />
      <Sec t={t} title="Every one">
        <Table t={t} head={['Team', 'Record', 'Power', 'Finish']} align={['left', 'left', 'right', 'left']}
          rows={rows.map(tm => [
            <><Dot c={t.colorOf(tm.manager?.slug)} /><Link t={t} onClick={() => open({ type: 'team', id: tm.id })}>{teamName(tm)}</Link></>,
            `${tm.wins}-${tm.losses}`, idx.powerById[tm.id] ? idx.powerById[tm.id].score.toFixed(1) : '—',
            <span style={{ color: outColor(t, tm) }}>{outcome(tm)}{tm.playoff_result === 'Champion' ? ' 🏆' : ''}</span>])} />
      </Sec>
    </>
  )
}
