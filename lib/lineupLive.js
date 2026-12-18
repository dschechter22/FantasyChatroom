// Weekly lineups for seasons the ESPN export files don't cover yet (the season
// in progress), rebuilt from the database: matchups for the games and
// roster_entries.stats (actual / started / proj / teamId per week) for the players.
// Same shapes the lineup loaders produce, so the lineup graphs can just append them.

import { supabase, fetchAll, LEAGUE_ID } from './supabase'

const FLEX_OK = new Set(['RB', 'WR', 'TE'])
// The league's lineup since 2025: QB, 2 RB, 2 WR, TE, 2 FLEX, K (2026 has no
// D/ST on any roster; the slot is kept in case one is ever started).
const DEFAULT_SLOTS = { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 2, 'D/ST': 1, K: 1 }

let cache = null
// afterYear: the last season the export files cover.
export function loadLiveLineups(afterYear) {
  if (!cache) cache = build(afterYear).catch(() => { cache = null; return null })
  return cache
}

async function build(afterYear) {
  const { data: teams } = await supabase.from('teams')
    .select('id, manager:manager_id(name), season:season_id(year)').eq('league_id', LEAGUE_ID)
  const live = (teams || []).filter(t => t.season?.year > afterYear)
  if (!live.length) return null
  const ids = live.map(t => t.id)
  const [{ data: matchups }, { data: entries }] = await Promise.all([
    fetchAll(() => supabase.from('matchups')
      .select('id, week, home_score, away_score, is_playoff, is_consolation, is_mol_bowl, home_team_id, away_team_id')
      .in('home_team_id', ids)),
    fetchAll(() => supabase.from('roster_entries')
      .select('id, team_id, stats, player:player_id(name, position, nfl_team)').in('team_id', ids)),
  ])
  const teamById = Object.fromEntries(live.map(t => [t.id, t]))

  // players[teamId][week] = [{ name, pos, nfl, start, pts, proj }]
  const byTeamWeek = {}
  ;(entries || []).forEach(e => {
    const s = e.stats || {}
    Object.keys(s.started || {}).forEach(wk => {
      const week = Number(wk)
      const owner = s.teamId?.[wk] || e.team_id
      ;((byTeamWeek[owner] ||= {})[week] ||= []).push({
        name: e.player?.name || '?', pos: e.player?.position || '?', nfl: e.player?.nfl_team || 'FA',
        start: s.started[wk] === true, pts: Number(s.actual?.[wk] ?? 0) || 0, proj: Number(s.proj?.[wk] ?? 0) || 0,
      })
    })
  })

  const games = []
  ;(matchups || []).forEach(m => {
    if (!((m.home_score ?? 0) > 0 || (m.away_score ?? 0) > 0)) return
    const type = !m.is_playoff && !m.is_consolation && !m.is_mol_bowl ? 'REGULAR'
      : m.is_consolation || m.is_mol_bowl ? 'LOSERS_CONSOLATION_LADDER' : 'WINNERS_BRACKET'
    ;[[m.home_team_id, m.away_team_id, m.home_score, m.away_score], [m.away_team_id, m.home_team_id, m.away_score, m.home_score]]
      .forEach(([tid, oid, score, opp]) => {
        const t = teamById[tid], o = teamById[oid]
        if (!t) return
        const players = assignSlots(byTeamWeek[tid]?.[m.week] || [])
        games.push({
          year: t.season.year, period: m.week, type, mgr: t.manager?.name || '?', opp: o?.manager?.name || null,
          total: score, oppTotal: opp, result: score > opp ? 1 : score < opp ? 0 : 0.5,
          week: { week: m.week, score, oppScore: opp, players },
        })
      })
  })

  // Season totals per player per manager, regular season only (lineup-history shape)
  const hist = {}
  games.filter(g => g.type === 'REGULAR').forEach(g => g.week.players.forEach(p => {
    const k = `${g.year}|${g.mgr}|${p.name}`
    const h = (hist[k] ||= { year: g.year, manager: g.mgr, player: p.name, pos: p.pos, nfl: p.nfl, startedPts: 0, starts: 0, benchPts: 0, weeks: 0, startedProj: 0 })
    h.weeks++
    if (p.start) { h.starts++; h.startedPts += p.pts; h.startedProj += p.proj } else if (p.slot !== 'IR') h.benchPts += p.pts
  }))
  const historyRows = Object.values(hist).map(h => ({
    ...h, startedPts: +h.startedPts.toFixed(2), benchPts: +h.benchPts.toFixed(2), startedProj: +h.startedProj.toFixed(2),
  }))

  return { seasons: [...new Set(live.map(t => t.season.year))].sort(), games, historyRows }
}

// The database keeps only started / not started, so give starters their
// lineup slots: each position fills its own slots first, extra RB/WR/TE go to FLEX.
function assignSlots(players) {
  const left = { ...DEFAULT_SLOTS }
  const starters = players.filter(p => p.start).sort((a, b) => b.pts - a.pts)
  const out = players.filter(p => !p.start).map(p => ({ ...p, slot: 'Bench' }))
  starters.forEach(p => {
    let slot = p.pos
    if (left[p.pos] > 0) left[p.pos]--
    else if (FLEX_OK.has(p.pos) && left.FLEX > 0) { left.FLEX--; slot = 'FLEX' }
    out.push({ ...p, slot })
  })
  return out
}
