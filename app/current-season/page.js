'use client'
import { useState, useEffect, useMemo, Fragment } from 'react'
import { supabase, LEAGUE_ID, fetchAll } from '../../lib/supabase'
import Nav from '../../components/Nav'
import { useLayout } from '../../hooks/useLayout'
import { projectedWeekLineup, lineupEfficiency, actualWeekLineup, isPlayed } from '../../lib/predictions'
import { weekEntries, latestRosterWeek, playedAvg } from '../../lib/rosters'
import { useSortableTable } from '../../hooks/useSortableTable'
import { resolveSchedule, REG_SEASON_WEEKS } from '../../lib/schedule'
import { computeByeImpact } from '../../lib/byeWeeks'
import TeamPanel from '../../components/TeamPanel'
import { SvgTip } from '../../components/ChartTip'
import PlayoffBracket from '../../components/PlayoffBracket'
import { sortStandings } from '../../lib/tiebreak'
import { clinchPicture } from '../../lib/clinch'
import { loadEspnAvgs, normName } from '../../lib/espnAvgs'
import { powerScores } from '../../lib/powerScore'
import { usePowerIndex } from '../../hooks/usePowerIndex'
export const dynamic = 'force-dynamic'

const SEASON = '2026-27'
const SEASON_YEAR = 2026

const MANAGER_COLORS = {
  'dan': '#4285F4', 'wally': '#EA4335', 'john': '#FBBC04', 'braden': '#34A853',
  'jm': '#FF6D00', 'big-e': '#46BDC6', 'mamby-tenner': '#7BAAF7', 'reid': '#F07B72',
  'freed': '#FCD04F', 'caden': '#71C287', 'dav': '#aaaaaa', 'bern-tenner': '#cccccc',
}

const median = (arr) => {
  if (!arr.length) return 0
  const s = [...arr].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 !== 0 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

// fpts/avg_pts are legacy season-cache columns that were never backfilled
// for 2026-27 -- real per-week numbers live in stats.actual[week] from the
// box-score seed files instead.
const actualStatsFor = (e, beforeWeek = Infinity) => {
  const actual = e.stats?.actual || {}
  const weeksWithData = Object.keys(actual).map(Number)
  const total = weeksWithData.reduce((s, w) => s + (actual[w] || 0), 0)
  // avg is per game actually played -- weeks out injured or on IR don't count as 0-point games
  return { total, avg: playedAvg(e.stats, beforeWeek), weeksPlayed: weeksWithData.length }
}

export default function CurrentSeasonPage() {
  const { d, effectiveMobile, bg, text, muted, border, cardBg, rowAlt, green, red, gold, blue, accent } = useLayout()
  const powerIndex = usePowerIndex()

  // ── shared data ──
  // `matchups` is games that have actually been played (every stat below counts
  // it); `allMatchups` also keeps the 0-0 rows the sync creates for the coming
  // week, which only the "this week" card needs.
  const [matchups, setMatchups] = useState([])
  const [poGames, setPoGames] = useState([])
  const [allMatchups, setAllMatchups] = useState([])
  const [teams, setTeams] = useState([])
  const [mounted, setMounted] = useState(false)

  // ── recap generator state ──
  const [recapWeek, setRecapWeek] = useState(null)
  const [summary, setSummary] = useState('')
  const [copied, setCopied] = useState(false)

  // ── sportsbook state ──
  const [sbGames, setSbGames] = useState([])

  // ── rosters state ──
  const [rosterEntries, setRosterEntries] = useState([])
  const [byeTeamId, setByeTeamId] = useState(null)
  const [ljTip, setLjTip] = useState(null)
  const [openTeamId, setOpenTeamId] = useState(null) // standings row whose team panel is open
  const [espnAvgs, setEspnAvgs] = useState({}) // ESPN's real season PPG by player name
  useEffect(() => { loadEspnAvgs().then(setEspnAvgs) }, [])
  const [rosterTeamId, setRosterTeamId] = useState(null)
  const [rosterWeek, setRosterWeek] = useState(1)

  // ── this week (real NFL games) state ──
  const [nflGames, setNflGames] = useState([])
  const [scheduleWeek, setScheduleWeek] = useState(null) // week shown in the NFL games section; defaults to the current week, picked from a dropdown
  const [nflLoading, setNflLoading] = useState(true)

  useEffect(() => { setMounted(true) }, [])

  // The current week is games played so far (most any team has played, from the
  // standings) plus one -- no date math, and it moves the moment a week's
  // results are loaded.
  const currentWeek = teams.length
    ? Math.min(18, Math.max(...teams.map(t => (t.wins || 0) + (t.losses || 0) + (t.ties || 0))) + 1)
    : null

  useEffect(() => {
    if (scheduleWeek == null && currentWeek != null) setScheduleWeek(currentWeek)
  }, [currentWeek])

  useEffect(() => {
    if (scheduleWeek == null) return
    let stale = false
    setNflLoading(true)
    fetch(`/api/nfl-schedule?week=${scheduleWeek}`)
      .then(res => res.json())
      .then(data => { if (!stale) setNflGames(data.games || []) })
      .catch(() => { if (!stale) setNflGames([]) })
      .finally(() => { if (!stale) setNflLoading(false) })
    return () => { stale = true }
  }, [scheduleWeek])

  useEffect(() => {
    fetchAll(() => supabase.from('matchups')
      .select('*, home_team:home_team_id(id, manager_id, team_name), away_team:away_team_id(id, manager_id, team_name), season:season_id(year)')
      .eq('league_id', LEAGUE_ID))
      .then(({ data }) => {
        const season = (data || []).filter(m => m.season?.year === SEASON_YEAR)
        const rows = season.filter(m => !m.is_playoff && !m.is_consolation && !m.is_mol_bowl)
        setPoGames(season.filter(m => m.is_playoff || m.is_consolation || m.is_mol_bowl))
        setAllMatchups(rows)
        setMatchups(rows.filter(isPlayed))
      })
    supabase.from('teams')
      .select('*, manager:manager_id(name, slug, id), season:season_id(year)')
      .eq('league_id', LEAGUE_ID)
      .then(({ data }) => setTeams((data || []).filter(t => t.season?.year === SEASON_YEAR)))
    supabase.from('sb_games')
      .select('*')
      .eq('season', SEASON)
      .eq('is_settled', false)
      .order('week', { ascending: false })
      .then(({ data }) => {
        if (!data?.length) return
        const latestWeek = data[0].week
        setSbGames(data.filter(g => g.week === latestWeek))
      })
  }, [])

  useEffect(() => {
    if (!teams.length) { setRosterEntries([]); return }
    const teamIds = teams.map(t => t.id)
    // nfl_team drives the bye-week analysis; if its migration hasn't run the
    // whole select errors, so fall back to the old columns rather than an
    // empty roster.
    supabase.from('roster_entries')
      .select('*, player:player_id(id, name, position, nfl_team)')
      .in('team_id', teamIds)
      .then(({ data, error }) => {
        if (!error) { setRosterEntries(data || []); return }
        supabase.from('roster_entries')
          .select('*, player:player_id(id, name, position)')
          .in('team_id', teamIds)
          .then(({ data: fallback }) => setRosterEntries(fallback || []))
      })
    if (!rosterTeamId) {
      const sorted = [...teams].sort((a, b) => (a.manager?.name || '').localeCompare(b.manager?.name || ''))
      setRosterTeamId(sorted[0]?.id || null)
    }
  }, [teams])

  // ── computed stats ──
  const weeks = [...new Set(matchups.map(m => m.week))].sort((a, b) => a - b)
  // per-player stats count completed weeks only: the sync stores 0.0 for games not yet played
  const statsFor = e => {
    const s = actualStatsFor(e, (weeks.length ? Math.max(...weeks) : 0) + 1)
    // ESPN's season average counts every game played, even before he joined this team
    const real = espnAvgs[normName(e.player?.name)]
    return real ? { ...s, avg: real.avg } : s
  }

  // This week's fantasy matchups: real matchup rows once they exist, the
  // fixed schedule filling in for weeks that haven't synced yet -- same
  // fallback pattern the scoreboard page uses. "This week" follows whatever
  // current week is (games played + 1), so it stays in sync without its own date math.
  const thisWeekMatchups = (() => {
    const wk = currentWeek || (weeks.length ? Math.max(...weeks) : 1)
    const real = allMatchups.filter(m => m.week === wk)
    // Keyed by team, not home/away pair -- a reversed pair would otherwise
    // show the same game twice.
    const booked = new Set(real.flatMap(m => [m.home_team?.id, m.away_team?.id]))
    const fixed = teams.length ? resolveSchedule(teams).games : []
    const fromFixed = fixed
      .filter(g => g.week === wk && !booked.has(g.homeId) && !booked.has(g.awayId))
      .map(g => ({
        id: `fixed-${g.homeId}-${g.awayId}`,
        home_team: teams.find(t => t.id === g.homeId),
        away_team: teams.find(t => t.id === g.awayId),
        home_score: null, away_score: null,
      }))
      .filter(g => g.home_team && g.away_team)
    return { week: wk, games: [...real, ...fromFixed] }
  })()

  const computeTeamData = () => {
    const td = {}
    teams.forEach(t => { td[t.id] = { id: t.id, name: t.manager?.name || '?', slug: t.manager?.slug, teamName: t.team_name, scores: [], wins: 0, losses: 0, pf: 0, pa: 0, allPlaySum: 0, gameLog: [] } })
    matchups.forEach(m => {
      const hId = m.home_team?.id, aId = m.away_team?.id
      if (td[hId]) { td[hId].scores.push(m.home_score); td[hId].pf += m.home_score; td[hId].pa += m.away_score; td[hId].gameLog.push({ week: m.week, score: m.home_score, oppScore: m.away_score, won: m.home_score > m.away_score }); if (m.home_score > m.away_score) td[hId].wins++; else if (m.home_score < m.away_score) td[hId].losses++ }
      if (td[aId]) { td[aId].scores.push(m.away_score); td[aId].pf += m.away_score; td[aId].pa += m.home_score; td[aId].gameLog.push({ week: m.week, score: m.away_score, oppScore: m.home_score, won: m.away_score > m.home_score }); if (m.away_score > m.home_score) td[aId].wins++; else if (m.away_score < m.home_score) td[aId].losses++ }
    })
    // teams.wins/losses is the source of truth (set directly by the weekly
    // results seed) -- trust it over a recount from matchups, which can lag
    // a week behind if a row hasn't synced/paged through yet.
    teams.forEach(t => { if (td[t.id]) { td[t.id].wins = t.wins; td[t.id].losses = t.losses } })
    weeks.forEach(wk => {
      const wkGames = matchups.filter(m => m.week === wk)
      const allScores = []
      wkGames.forEach(m => { allScores.push({ teamId: m.home_team?.id, score: m.home_score }); allScores.push({ teamId: m.away_team?.id, score: m.away_score }) })
      const n = allScores.length
      if (n < 2) return
      allScores.forEach(({ teamId, score }) => { if (td[teamId]) td[teamId].allPlaySum += allScores.filter(o => o.teamId !== teamId && score > o.score).length / (n - 1) })
    })
    return td
  }

  const teamData = teams.length > 0 && matchups.length > 0 ? computeTeamData() : {}

  // Position rank across the whole league, by season-to-date average actual
  // points (not total) -- players with no actual data on file yet aren't
  // ranked rather than being placed arbitrarily at the bottom.
  const posRankMap = (() => {
    const byPos = {}
    rosterEntries.forEach(e => {
      const avg = statsFor(e).avg
      const pos = e.player?.position
      if (avg == null || !pos) return
      ;(byPos[pos] ||= []).push({ id: e.id, avg })
    })
    const map = {}
    Object.values(byPos).forEach(arr => {
      arr.sort((a, b) => b.avg - a.avg).forEach((x, i) => { map[x.id] = i + 1 })
    })
    return map
  })()

  // Season-to-date Start % per team (informational only -- see Power
  // Rankings for the full explanation): average, across weeks with
  // per-player stats on file, of real-starters points vs. best-possible-
  // lineup points.
  const latestRoster = latestRosterWeek(rosterEntries)
  const startPctFor = (teamId) => {
    const pcts = weeks.map(wk => lineupEfficiency(weekEntries(rosterEntries, teamId, wk, latestRoster), wk)).filter(Boolean).map(e => e.pct)
    return pcts.length ? parseFloat((pcts.reduce((s, p) => s + p, 0) / pcts.length).toFixed(1)) : null
  }

  // What a team's PF/PPG would be had they started the optimal lineup every
  // week -- same "best possible lineup" (actualWeekLineup) and same
  // per-week data-completeness gate as Start % above, just summed instead
  // of compared against the real total.
  const maxStatsFor = (teamId) => {
    const totals = weeks.map(wk => {
      // The roster as it stood that week (players since dropped or traded
      // included, players added later excluded). Only players with a score on
      // file count; 9 = a full starting lineup's worth.
      const withActual = weekEntries(rosterEntries, teamId, wk, latestRoster).filter(e => e.stats?.actual?.[wk] != null)
      if (withActual.length < 9) return null
      return actualWeekLineup(withActual, wk).total || null
    }).filter(t => t != null)
    if (!totals.length) return { maxPf: null, maxAvg: null }
    const maxPf = parseFloat(totals.reduce((s, t) => s + t, 0).toFixed(1))
    return { maxPf, maxAvg: parseFloat((maxPf / totals.length).toFixed(1)) }
  }

  const rows = Object.values(teamData).map(({ id, name, slug, teamName, scores, wins, losses, pf, pa, allPlaySum, gameLog }) => {
    const games = wins + losses
    const winPct = games > 0 ? wins / games : 0
    const avgScore = scores.length > 0 ? pf / scores.length : 0
    const med = median(scores)
    const allPlayWinPct = weeks.length > 0 ? allPlaySum / weeks.length : 0
    const luckRaw = parseFloat((wins - allPlaySum).toFixed(2))
    const std = scores.length > 1 ? parseFloat(Math.sqrt(scores.reduce((s, x) => s + Math.pow(x - avgScore, 2), 0) / scores.length).toFixed(2)) : 0
    const sortedLog = [...gameLog].sort((a, b) => a.week - b.week)
    let curStreak = 0, streakType = null
    for (let i = sortedLog.length - 1; i >= 0; i--) {
      const w = sortedLog[i].won
      if (streakType === null) { streakType = w; curStreak = 1 }
      else if (w === streakType) curStreak++
      else break
    }
    return { id, name, slug, teamName, wins, losses, pf, pa, winPct, avgScore, medScore: med, allPlayWinPct, allPlaySum, luckRaw, std, streak: curStreak, streakWin: streakType, scores, gameLog: sortedLog, startPct: startPctFor(id), ...maxStatsFor(id) }
  })


  // Bye-week schedule luck: the starting ppg each team's remaining opponents
  // lose to NFL byes. Opponents only -- a team's own losses scale with roster
  // strength, not schedule.
  const byeFromWeek = (weeks.length ? Math.max(...weeks) : 0) + 1
  const byeImpact = teams.length > 0 && rosterEntries.length > 0 && byeFromWeek <= REG_SEASON_WEEKS
    ? computeByeImpact({
        teams,
        games: resolveSchedule(teams).games,
        fromWeek: byeFromWeek,
        toWeek: REG_SEASON_WEEKS,
        getPpg: e => statsFor(e).avg,
        rosterFor: id => weekEntries(rosterEntries, id, undefined, latestRoster),
      })
    : []
  const byeTable = useSortableTable(byeImpact, { defaultKey: 'oppLost', defaultDir: 'desc', filterKeys: ['name', 'teamName'] })

  // Strength of schedule: the average points per game of a team's opponents,
  // with each opponent's game against that team left out (a team shouldn't be
  // rated tougher or softer by how it fared against you). Played = opponents
  // already faced, Left = opponents still on the fixed schedule, Overall =
  // both weighted by number of games. Higher = tougher. Left is also reduced by
  // the starting points each remaining opponent is expected to lose to NFL byes
  // that week (same numbers as the Bye Week Schedule Luck table); Played is not,
  // since past opponents' scores already include their byes.
  const sosById = (() => {
    const scoreOf = {}, faced = {}
    teams.forEach(t => { scoreOf[t.id] = {}; faced[t.id] = [] })
    matchups.forEach(m => {
      const h = m.home_team?.id, a = m.away_team?.id
      if (!scoreOf[h] || !scoreOf[a]) return
      scoreOf[h][m.week] = m.home_score; scoreOf[a][m.week] = m.away_score
      faced[h].push({ week: m.week, oppId: a }); faced[a].push({ week: m.week, oppId: h })
    })
    const lastWeek = weeks.length ? Math.max(...weeks) : 0
    const upcoming = teams.length ? resolveSchedule(teams).games.filter(g => g.week > lastWeek) : []
    const oppAvg = (teamId, oppId) => {
      const skip = new Set(faced[teamId].filter(f => f.oppId === oppId).map(f => f.week))
      const vals = Object.entries(scoreOf[oppId] || {}).filter(([w]) => !skip.has(Number(w))).map(([, s]) => s)
      return vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null
    }
    // opponent starting ppg lost to byes (after bench), by team and week
    const byeLoss = {}
    byeImpact.forEach(r => { byeLoss[r.id] = {}; r.weeks.forEach(w => { byeLoss[r.id][w.week] = w.oppEffective }) })
    const mean = arr => (arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : null)
    const out = {}
    teams.forEach(t => {
      const played = faced[t.id].map(f => oppAvg(t.id, f.oppId)).filter(v => v != null)
      const left = upcoming
        .filter(g => g.homeId === t.id || g.awayId === t.id)
        .map(g => {
          const a = oppAvg(t.id, g.homeId === t.id ? g.awayId : g.homeId)
          // that week's NFL byes cost the opponent some starting-lineup points
          return a == null ? null : a - (byeLoss[t.id]?.[g.week] || 0)
        }).filter(v => v != null)
      out[t.id] = {
        sosPlayed: mean(played), sosLeft: mean(left), sosAll: mean([...played, ...left]),
        sosGamesLeft: left.length,
        sosByeDrag: byeLoss[t.id] ? Object.values(byeLoss[t.id]).reduce((x, y) => x + y, 0) : null,
      }
    })
    // 1 = toughest
    ;['sosPlayed', 'sosLeft', 'sosAll'].forEach(k => {
      const ids = Object.keys(out).filter(id => out[id][k] != null).sort((a, b) => out[b][k] - out[a][k])
      ids.forEach((id, i) => { out[id][k + 'Rank'] = i + 1 })
      const avg = mean(ids.map(id => out[id][k]))
      ids.forEach(id => { out[id][k + 'Rel'] = out[id][k] - avg })
    })
    Object.values(out).forEach(o => { o.sosOutlook = o.sosPlayed != null && o.sosLeft != null ? o.sosLeft - o.sosPlayed : null })
    return out
  })()
  rows.forEach(r => Object.assign(r, sosById[r.id] || {}))
  // Red = tougher than the league average, green = easier
  const sosColor = rel => (rel == null ? muted : rel > 0.05 ? red : rel < -0.05 ? green : muted)
  const sosCell = (r, k) => (r[k] == null ? '—' : (
    <>{r[k].toFixed(1)} <span style={{ color: sosColor(r[k + 'Rel']), fontSize: '10px' }}>#{r[k + 'Rank']}</span></>
  ))
  const sosTable = useSortableTable(rows, { defaultKey: 'sosAll', defaultDir: 'desc', filterKeys: ['name', 'teamName'] })

  // Power score on the league's all-time scale (lib/powerScore.js)
  const powerOf = r => ({ avg: r.avgScore, median: r.medScore, allPlay: r.allPlayWinPct, games: r.scores.length })
  const rowPower = powerScores(rows, powerIndex?.scale, powerOf)
  const ranked = rows.map((r, i) => ({
    ...r,
    powerScore: rowPower[i],
    diff: parseFloat((r.pf - r.pa).toFixed(2)),
  })).sort((a, b) => (b.powerScore ?? -Infinity) - (a.powerScore ?? -Infinity))

  const powerTable = useSortableTable(ranked, { defaultKey: 'powerScore', defaultDir: 'desc', filterKeys: ['name', 'teamName'] })


  // wins, then head-to-head among teams that are level (the league's tiebreak), then points for
  const standings = sortStandings(rows, matchups)

  // y = clinched a playoff berth, z = clinched a bye. Memoized: it plays out
  // every remaining result.
  const clinch = useMemo(() => (teams.length ? clinchPicture({
    teams: teams.map(t => ({ id: t.id, wins: t.wins || 0, losses: t.losses || 0, ties: t.ties || 0, pf: rows.find(r => r.id === t.id)?.pf || 0 })),
    schedule: resolveSchedule(teams).games,
    matchups,
  }) : null), [teams, matchups])
  const clinchMark = id => {
    const mark = clinch?.byTeam[id]?.mark
    return mark ? <span title={mark === 'z' ? 'Clinched a first-round bye' : 'Clinched a playoff berth'} style={{ color: green, fontWeight: '700' }}> - {mark}</span> : null
  }
  const clinchLegend = clinch && Object.values(clinch.byTeam).some(e => e.mark) && (
    <p style={{ color: muted, fontSize: '11px', marginTop: '10px' }}>y — clinched playoff berth · z — clinched first-round bye</p>
  )
  const ljRanked = [...rows].sort((a, b) => b.allPlayWinPct - a.allPlayWinPct)

  // Same All-Play Win% vs Luck bubble plot as the dedicated /lj-index page,
  // reused here so the 2026-27 tab doesn't only show the table.
  const ljPlotData = (() => {
    if (!rows.length) return []
    const avgAp = rows.reduce((s, r) => s + r.allPlayWinPct, 0) / rows.length
    const avgLuck = rows.reduce((s, r) => s + r.luckRaw, 0) / rows.length
    const powerByName = Object.fromEntries(ranked.map(r => [r.name, r.powerScore]))
    const powers = Object.values(powerByName).filter(v => v != null)
    const maxPower = Math.max(...powers)
    const minPower = Math.min(...powers)
    return rows.map(r => {
      const games = Math.max(r.wins + r.losses, 1)
      const power = powerByName[r.name] ?? 0
      return {
        name: r.name,
        slug: r.slug,
        wins: r.wins,
        losses: r.losses,
        x: parseFloat(((r.allPlayWinPct - avgAp) * 100).toFixed(1)),
        y: parseFloat((((r.luckRaw - avgLuck) / games) * 100).toFixed(1)),
        powerNorm: maxPower === minPower ? 0.5 : (power - minPower) / (maxPower - minPower),
        allPlayWinPct: parseFloat((r.allPlayWinPct * 100).toFixed(1)),
        luckRaw: r.luckRaw,
        avgScore: parseFloat(r.avgScore.toFixed(1)),
      }
    })
  })()

  // ── power ranking movement ──
  const prevRanked = (() => {
    if (weeks.length < 2) return []
    const prevWeeks = weeks.slice(0, -1)
    const ptd = {}
    teams.forEach(t => { ptd[t.id] = { name: t.manager?.name || '?', scores: [], wins: 0, losses: 0, pf: 0, allPlaySum: 0 } })
    matchups.filter(m => prevWeeks.includes(m.week)).forEach(m => {
      const hId = m.home_team?.id, aId = m.away_team?.id
      if (ptd[hId]) { ptd[hId].scores.push(m.home_score); ptd[hId].pf += m.home_score; if (m.home_score > m.away_score) ptd[hId].wins++; else if (m.home_score < m.away_score) ptd[hId].losses++ }
      if (ptd[aId]) { ptd[aId].scores.push(m.away_score); ptd[aId].pf += m.away_score; if (m.away_score > m.home_score) ptd[aId].wins++; else if (m.away_score < m.home_score) ptd[aId].losses++ }
    })
    prevWeeks.forEach(wk => {
      const wkGames = matchups.filter(m => m.week === wk)
      const allScores = []
      wkGames.forEach(m => { allScores.push({ teamId: m.home_team?.id, score: m.home_score }); allScores.push({ teamId: m.away_team?.id, score: m.away_score }) })
      const n = allScores.length; if (n < 2) return
      allScores.forEach(({ teamId, score }) => { if (ptd[teamId]) ptd[teamId].allPlaySum += allScores.filter(o => o.teamId !== teamId && score > o.score).length / (n - 1) })
    })
    const prevRows = Object.values(ptd).map(({ name, scores, wins, losses, pf, allPlaySum }) => {
      const games = wins + losses, winPct = games > 0 ? wins / games : 0
      const avgScore = scores.length > 0 ? pf / scores.length : 0, med = median(scores)
      const allPlayWinPct = prevWeeks.length > 0 ? allPlaySum / prevWeeks.length : 0
      return { name, winPct, avgScore, medScore: med, allPlayWinPct, scores }
    })
    const prevPower = powerScores(prevRows, powerIndex?.scale, powerOf)
    return prevRows.map((r, i) => ({ name: r.name, powerScore: prevPower[i] })).sort((a, b) => (b.powerScore ?? -Infinity) - (a.powerScore ?? -Infinity))
  })()

  // ── superlatives ──
  const superlatives = (() => {
    if (!rows.length || !matchups.length) return null
    const allScoresFlat = matchups.flatMap(m => [
      { name: teamData[m.home_team?.id]?.name, score: m.home_score, won: m.home_score > m.away_score, week: m.week, oppScore: m.away_score },
      { name: teamData[m.away_team?.id]?.name, score: m.away_score, won: m.away_score > m.home_score, week: m.week, oppScore: m.home_score },
    ]).filter(x => x.name)

    const highScore = [...allScoresFlat].sort((a, b) => b.score - a.score)[0]
    const lowScore = [...allScoresFlat].sort((a, b) => a.score - b.score)[0]
    const highLoss = [...allScoresFlat].filter(x => !x.won).sort((a, b) => b.score - a.score)[0]

    const margins = matchups.map(m => ({ winner: teamData[m.home_team?.id]?.name || '?', loser: teamData[m.away_team?.id]?.name || '?', winScore: m.home_score > m.away_score ? m.home_score : m.away_score, loseScore: m.home_score > m.away_score ? m.away_score : m.home_score, margin: parseFloat(Math.abs(m.home_score - m.away_score).toFixed(2)), week: m.week, ...(m.home_score < m.away_score ? { winner: teamData[m.away_team?.id]?.name, loser: teamData[m.home_team?.id]?.name } : {}) }))
    const biggestWin = [...margins].sort((a, b) => b.margin - a.margin)[0]
    const closestGame = [...margins].sort((a, b) => a.margin - b.margin)[0]

    const seasonMedian = median(allScoresFlat.map(x => x.score))
    const medianMan = rows.reduce((best, r) => !best || Math.abs(r.avgScore - seasonMedian) < Math.abs(best.avgScore - seasonMedian) ? r : best, null)

    // weekly luck: for each week find who lost H2H but won all-play and vice versa
    let mostUnluckyWeek = null, mostLuckyWeek = null
    weeks.forEach(wk => {
      const wkGames = matchups.filter(m => m.week === wk)
      const allScores = []
      wkGames.forEach(m => { allScores.push({ teamId: m.home_team?.id, name: teamData[m.home_team?.id]?.name, score: m.home_score }); allScores.push({ teamId: m.away_team?.id, name: teamData[m.away_team?.id]?.name, score: m.away_score }) })
      const n = allScores.length; if (n < 2) return
      const apWins = {}
      allScores.forEach(({ teamId, score }) => { apWins[teamId] = allScores.filter(o => o.teamId !== teamId && score > o.score).length })
      wkGames.forEach(m => {
        const hWon = m.home_score > m.away_score
        const hAp = apWins[m.home_team?.id] || 0, aAp = apWins[m.away_team?.id] || 0
        const hName = teamData[m.home_team?.id]?.name, aName = teamData[m.away_team?.id]?.name
        if (!hWon && hAp > aAp) { if (!mostUnluckyWeek || hAp > mostUnluckyWeek.apWins) mostUnluckyWeek = { name: hName, week: wk, score: m.home_score, oppScore: m.away_score, apWins: hAp } }
        if (hWon && aAp > hAp) { if (!mostUnluckyWeek || aAp > mostUnluckyWeek.apWins) mostUnluckyWeek = { name: aName, week: wk, score: m.away_score, oppScore: m.home_score, apWins: aAp } }
        if (hWon && hAp < aAp) { if (!mostLuckyWeek || (n - 1 - hAp) > (mostLuckyWeek.apLosses || 0)) mostLuckyWeek = { name: hName, week: wk, score: m.home_score, oppScore: m.away_score, apLosses: n - 1 - hAp } }
        if (!hWon && aAp < hAp) { if (!mostLuckyWeek || (n - 1 - aAp) > (mostLuckyWeek.apLosses || 0)) mostLuckyWeek = { name: aName, week: wk, score: m.away_score, oppScore: m.home_score, apLosses: n - 1 - aAp } }
      })
    })

    const leader = standings[0]
    const basement = standings[standings.length - 1]
    const hotStreak = [...rows].filter(r => r.streakWin).sort((a, b) => b.streak - a.streak)[0]
    const coldStreak = [...rows].filter(r => r.streakWin === false).sort((a, b) => b.streak - a.streak)[0]
    const mostVolatile = [...rows].sort((a, b) => b.std - a.std)[0]
    const mostConsistent = [...rows].sort((a, b) => a.std - b.std)[0]
    const mostPF = [...rows].sort((a, b) => b.pf - a.pf)[0]
    const mostPA = [...rows].sort((a, b) => b.pa - a.pa)[0]
    const prLeader = ranked[0]
    const ljLeader = ljRanked[0]
    const luckiest = [...rows].sort((a, b) => b.luckRaw - a.luckRaw)[0]
    const unluckiest = [...rows].sort((a, b) => a.luckRaw - b.luckRaw)[0]
    const withStartPct = rows.filter(r => r.startPct != null)
    const bestStarter = withStartPct.length ? [...withStartPct].sort((a, b) => b.startPct - a.startPct)[0] : null
    const worstStarter = withStartPct.length ? [...withStartPct].sort((a, b) => a.startPct - b.startPct)[0] : null

    let prRise = null, prDrop = null
    if (prevRanked.length) {
      ranked.forEach((r, curIdx) => {
        const prev = prevRanked.findIndex(p => p.name === r.name)
        if (prev < 0) return
        const move = prev - curIdx
        if (!prRise || move > prRise.move) prRise = { name: r.name, move, from: prev + 1, to: curIdx + 1 }
        if (!prDrop || move < prDrop.move) prDrop = { name: r.name, move, from: prev + 1, to: curIdx + 1 }
      })
    }

    return { highScore, lowScore, highLoss, biggestWin, closestGame, medianMan, mostUnluckyWeek, mostLuckyWeek, leader, basement, hotStreak, coldStreak, mostVolatile, mostConsistent, mostPF, mostPA, prLeader, prRise, prDrop, ljLeader, luckiest, unluckiest, bestStarter, worstStarter }
  })()

  const generateSummary = (wk) => {
    if (!wk || !matchups.length) return
    const weekGames = matchups.filter(m => m.week === wk)
    const priorGames = matchups.filter(m => m.week <= wk)
    const priorWeeks = [...new Set(priorGames.map(m => m.week))].sort((a, b) => a - b)

    // standings + metrics through this week
    const td = {}
    teams.forEach(t => { td[t.id] = { id: t.id, name: t.manager?.name || '?', scores: [], wins: 0, losses: 0, pf: 0, pa: 0, allPlaySum: 0 } })
    priorGames.forEach(m => {
      const hId = m.home_team?.id, aId = m.away_team?.id
      if (td[hId]) { td[hId].scores.push(m.home_score); td[hId].pf += m.home_score; td[hId].pa += m.away_score; if (m.home_score > m.away_score) td[hId].wins++; else if (m.home_score < m.away_score) td[hId].losses++ }
      if (td[aId]) { td[aId].scores.push(m.away_score); td[aId].pf += m.away_score; td[aId].pa += m.home_score; if (m.away_score > m.home_score) td[aId].wins++; else if (m.away_score < m.home_score) td[aId].losses++ }
    })
    priorWeeks.forEach(w => {
      const wkGames = priorGames.filter(m => m.week === w)
      const allScores = []
      wkGames.forEach(m => { allScores.push({ teamId: m.home_team?.id, score: m.home_score }); allScores.push({ teamId: m.away_team?.id, score: m.away_score }) })
      const n = allScores.length; if (n < 2) return
      allScores.forEach(({ teamId, score }) => { if (td[teamId]) td[teamId].allPlaySum += allScores.filter(o => o.teamId !== teamId && score > o.score).length / (n - 1) })
    })
    const wkRows = Object.values(td).map(({ id, name, scores, wins, losses, pf, pa, allPlaySum }) => {
      const games = wins + losses, winPct = games > 0 ? wins / games : 0
      const avgScore = scores.length > 0 ? pf / scores.length : 0, med = median(scores)
      const allPlayWinPct = priorWeeks.length > 0 ? allPlaySum / priorWeeks.length : 0
      return { id, name, wins, losses, pf, pa, winPct, avgScore, medScore: med, allPlayWinPct, allPlaySum, scores }
    })
    const wkPower = powerScores(wkRows, powerIndex?.scale, powerOf)
    const wkRanked = wkRows.map((r, i) => ({ ...r, powerScore: wkPower[i] })).sort((a, b) => (b.powerScore ?? -Infinity) - (a.powerScore ?? -Infinity))
    const wkStandings = sortStandings(wkRows, priorGames)
    const wkLj = [...wkRows].sort((a, b) => b.allPlayWinPct - a.allPlayWinPct)

    const allWeekScores = []
    weekGames.forEach(m => {
      allWeekScores.push({ name: td[m.home_team?.id]?.name, score: m.home_score, won: m.home_score > m.away_score })
      allWeekScores.push({ name: td[m.away_team?.id]?.name, score: m.away_score, won: m.away_score > m.home_score })
    })
    const highScore = [...allWeekScores].sort((a, b) => b.score - a.score)[0]
    const lowScore = [...allWeekScores].sort((a, b) => a.score - b.score)[0]
    const margins = weekGames.map(m => {
      const hWon = m.home_score > m.away_score
      return { winner: td[hWon ? m.home_team?.id : m.away_team?.id]?.name, loser: td[hWon ? m.away_team?.id : m.home_team?.id]?.name, margin: parseFloat(Math.abs(m.home_score - m.away_score).toFixed(2)), winScore: Math.max(m.home_score, m.away_score), loseScore: Math.min(m.home_score, m.away_score) }
    })
    const biggestWin = [...margins].sort((a, b) => b.margin - a.margin)[0]
    const closestGame = [...margins].sort((a, b) => a.margin - b.margin)[0]

    const lines = []
    lines.push(`🏈 WEEK ${wk} RECAP — 2026-27 SEASON`)
    lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
    lines.push('')
    lines.push('📊 MATCHUP RESULTS')
    weekGames.forEach(m => {
      const hWon = m.home_score > m.away_score
      const hName = td[m.home_team?.id]?.name, aName = td[m.away_team?.id]?.name
      lines.push(`  ${hWon ? '✅' : '❌'} ${hName}: ${m.home_score?.toFixed(2)}  vs  ${aName}: ${m.away_score?.toFixed(2)} ${!hWon ? '✅' : '❌'}`)
    })
    lines.push('')
    lines.push('📈 STANDINGS')
    wkStandings.forEach((r, i) => { lines.push(`  ${ordinal(i + 1).padEnd(4)} ${r.name.padEnd(12)} ${r.wins}-${r.losses}  (${r.pf.toFixed(1)} PF)`) })
    lines.push('')
    lines.push('⚡ POWER RANKINGS')
    wkRanked.forEach((r, i) => { lines.push(`  ${ordinal(i + 1).padEnd(4)} ${r.name.padEnd(12)} ${r.wins}-${r.losses}  PWR: ${r.powerScore?.toFixed(1) ?? '—'}`) })
    lines.push('')
    lines.push('🎯 LJ INDEX (ALL-PLAY WIN%)')
    wkLj.forEach((r, i) => { lines.push(`  ${ordinal(i + 1).padEnd(4)} ${r.name.padEnd(12)} ${(r.allPlayWinPct * 100).toFixed(1)}%  (${r.allPlaySum.toFixed(1)} all-play W)`) })
    lines.push('')
    lines.push(`🏆 WEEK ${wk} SUPERLATIVES`)
    if (highScore) lines.push(`  🔥 High Score:   ${highScore.name} — ${highScore.score?.toFixed(2)} pts`)
    if (lowScore) lines.push(`  💀 Low Score:    ${lowScore.name} — ${lowScore.score?.toFixed(2)} pts`)
    if (biggestWin) lines.push(`  📈 Biggest Win:  ${biggestWin.winner} def. ${biggestWin.loser} by ${biggestWin.margin}`)
    if (closestGame) lines.push(`  😰 Closest:      ${closestGame.winner} def. ${closestGame.loser} by ${closestGame.margin}`)

    setSummary(lines.join('\n'))
  }

  if (!mounted) return null

  const hStyle = (align = 'left') => ({ padding: '10px 14px', fontSize: '10px', letterSpacing: '0.15em', textTransform: 'uppercase', color: muted, textAlign: align, borderBottom: `1px solid ${border}`, fontWeight: '500', whiteSpace: 'nowrap' })
  const sortHStyle = (align = 'left') => ({ ...hStyle(align), cursor: 'pointer', userSelect: 'none' })
  const cStyle = (align = 'left') => ({ padding: '12px 14px', fontSize: '13px', textAlign: align, borderBottom: `1px solid ${border}`, color: text, whiteSpace: 'nowrap' })

  // `id` is the anchor the 2026-27 menu links to; scroll-margin-top in Nav
  // keeps the target clear of the fixed bar.
  const SectionLabel = ({ children, id }) => (
    <p id={id} style={{ fontSize: '11px', letterSpacing: '0.25em', textTransform: 'uppercase', color: text, marginBottom: '20px', borderLeft: `3px solid ${accent}`, paddingLeft: '10px' }}>{children}</p>
  )

  const StatCard = ({ label, value, sub, color }) => (
    <div style={{ background: cardBg, padding: '18px 20px', borderTop: `2px solid ${color || border}` }}>
      <div style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>{label}</div>
      <div style={{ fontFamily: "'Playfair Display', serif", fontWeight: '700', fontSize: '17px', color: text, marginBottom: '4px', lineHeight: 1.3 }}>{value}</div>
      {sub && <div style={{ fontSize: '11px', color: muted, lineHeight: 1.5 }}>{sub}</div>}
    </div>
  )

  return (
    <div style={{ background: bg, minHeight: '100vh', color: text, fontFamily: "'Inter', sans-serif" }}>
      <Nav />

      <div style={{ maxWidth: '1400px', margin: '0 auto', padding: effectiveMobile ? '90px 16px 60px' : '120px 24px 80px' }}>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? '36px' : 'clamp(40px,6vw,72px)', fontWeight: '400', letterSpacing: '-0.02em', marginBottom: '4px' }}>2026-27 Season</h1>
        <p style={{ color: muted, fontSize: '13px', marginBottom: '56px' }}>Live dashboard — updates as scores come in</p>

        {/* ── SECTION: STANDINGS ── */}
        {standings.length > 0 && (
          <div style={{ marginBottom: '64px' }}>
            <SectionLabel id="standings">Standings</SectionLabel>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                <thead>
                  <tr style={{ background: cardBg }}>
                    <th style={hStyle('center')}>Rk</th>
                    <th style={hStyle()}>Manager</th>
                    <th style={hStyle('center')}>W</th>
                    <th style={hStyle('center')}>L</th>
                    <th style={hStyle('right')}>PF</th>
                    <th style={hStyle('right')}>PA</th>
                    <th style={hStyle('right')}>Diff</th>
                    <th style={hStyle('right')}>Avg</th>
                    <th style={hStyle('right')}>SOS</th>
                    <th style={hStyle('center')}></th>
                  </tr>
                </thead>
                <tbody>
                  {standings.map((r, i) => {
                    const diff = parseFloat((r.pf - r.pa).toFixed(2))
                    const playoff = i < 6
                    const bubble = i === 5
                    const open = openTeamId === r.id
                    return (
                      <Fragment key={r.name}>
                      <tr onClick={() => setOpenTeamId(open ? null : r.id)} style={{ background: open ? (d ? 'var(--fc-highlight)' : '#e3e9f4') : i % 2 === 0 ? 'transparent' : rowAlt, cursor: 'pointer', boxShadow: open ? `inset 3px 0 0 ${accent}` : 'none' }}>
                        <td style={{ ...cStyle('center'), color: playoff ? (bubble ? gold : green) : muted, fontWeight: '600' }}>{ordinal(i + 1)}</td>
                        <td style={{ ...cStyle(), fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <span>{r.name}{clinchMark(r.id)}</span>
                            {bubble && !clinch?.byTeam[r.id]?.mark && <span style={{ fontSize: '9px', color: gold, border: `1px solid ${gold}`, padding: '1px 4px', letterSpacing: '0.1em' }}>BUBBLE</span>}
                          </span>
                        </td>
                        <td style={cStyle('center')}>{r.wins}</td>
                        <td style={cStyle('center')}>{r.losses}</td>
                        <td style={cStyle('right')}>{r.pf.toFixed(1)}</td>
                        <td style={cStyle('right')}>{r.pa.toFixed(1)}</td>
                        <td style={{ ...cStyle('right'), color: diff >= 0 ? green : red }}>{diff >= 0 ? '+' : ''}{diff.toFixed(1)}</td>
                        <td style={cStyle('right')}>{r.avgScore.toFixed(1)}</td>
                        <td style={cStyle('right')}>{sosCell(r, 'sosAll')}</td>
                        <td style={{ ...cStyle('center'), color: muted, fontSize: '11px', width: '34px' }}>{open ? '▲' : '▼'}</td>
                      </tr>
                      {open && (
                        <tr>
                          <td colSpan={10} style={{ padding: 0, borderBottom: `1px solid ${border}` }}>
                            <TeamPanel teamId={r.id} />
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {clinchLegend}
          </div>
        )}

        {/* ── SECTION: PLAYOFF BRACKET (once the regular season is over) ── */}
        {teams.length > 0 && matchups.length > 0 && Math.max(...matchups.map(m => m.week)) >= REG_SEASON_WEEKS && (
          <div style={{ marginBottom: '64px' }}>
            <SectionLabel id="bracket">Playoff Bracket</SectionLabel>
            <PlayoffBracket year={SEASON_YEAR} teams={teams} regMatchups={allMatchups} poGames={poGames} regWeeks={REG_SEASON_WEEKS}
              onMolBowl={(id, on) => setPoGames(prev => prev.map(m => (m.id === id ? { ...m, is_mol_bowl: on } : m)))} />
          </div>
        )}

        {/* ── SECTION: CLINCH SCENARIOS ── */}
        {clinch && (
          <div style={{ marginBottom: '64px' }}>
            <SectionLabel id="clinch">{clinch.nextWeek ? `Clinch Scenarios — Week ${clinch.nextWeek}` : 'Clinched'}</SectionLabel>
            <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1fr 1fr', gap: '16px', alignItems: 'start' }}>
              {[['berth', 'Playoff Berth', 'y', 'Top 6'], ['bye', 'First-Round Bye', 'z', 'Top 2']].map(([key, title, letter, cut]) => {
                const group = status => standings.filter(r => clinch.byTeam[r.id]?.[key].status === status)
                const done = group('clinched'), can = group('canClinch'), alive = group('alive'), out = group('out')
                const nameOf = id => standings.find(r => r.id === id)?.name
                const span = clinch.weeksLeft > 1 ? 'rest of season' : 'this week'
                const pointsText = p => (p.gap > 0
                  ? `not get outscored by ${nameOf(p.teamId)} by ${p.gap.toFixed(2)}+ ${span}`
                  : p.gap < 0
                    ? `outscore ${nameOf(p.teamId)} by more than ${(-p.gap).toFixed(2)} ${span}`
                    : `outscore ${nameOf(p.teamId)} ${span}`)
                const phrase = o => [
                  ...o.results.map(p => (p.own ? p.result : `${nameOf(p.teamId)} loss`)),
                  ...o.points.map(pointsText),
                ].join(' + ')
                const line = (label, list) => list.length > 0 && (
                  <div style={{ padding: '10px 16px', fontSize: '12px', color: muted, borderTop: `1px solid ${border}` }}>
                    {label}: {list.map(r => r.name).join(', ')}
                  </div>
                )
                return (
                  <div key={key} style={{ border: `1px solid ${border}`, background: cardBg }}>
                    <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', fontSize: '10px', letterSpacing: '0.15em', textTransform: 'uppercase', color: muted }}>
                      <span>{title}</span><span>{cut}</span>
                    </div>
                    {done.length > 0 && (
                      <div style={{ padding: '10px 16px', borderTop: `1px solid ${border}`, fontSize: '13px' }}>
                        <span style={{ color: green, fontWeight: '600' }}>Clinched ({letter}): </span>{done.map(r => r.name).join(', ')}
                      </div>
                    )}
                    {can.map(r => (
                      <div key={r.id} style={{ padding: '10px 16px', borderTop: `1px solid ${border}` }}>
                        <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '15px', marginBottom: '4px' }}>{r.name} <span style={{ fontFamily: 'inherit', fontSize: '11px', color: muted }}>clinches with</span></div>
                        {clinch.byTeam[r.id][key].options.slice(0, 4).map((o, i) => (
                          <div key={i} style={{ fontSize: '13px', lineHeight: 1.6 }}>
                            {i > 0 && <span style={{ color: gold, fontSize: '10px', letterSpacing: '0.1em', marginRight: '6px' }}>OR</span>}
                            {phrase(o)}
                          </div>
                        ))}
                        {clinch.byTeam[r.id][key].options.length > 4 && (
                          <details>
                            <summary style={{ fontSize: '11px', color: muted, cursor: 'pointer', marginTop: '4px' }}>{clinch.byTeam[r.id][key].options.length - 4} more ways</summary>
                            {clinch.byTeam[r.id][key].options.slice(4).map((o, i) => (
                              <div key={i} style={{ fontSize: '13px', lineHeight: 1.6 }}>
                                <span style={{ color: gold, fontSize: '10px', letterSpacing: '0.1em', marginRight: '6px' }}>OR</span>
                                {phrase(o)}
                              </div>
                            ))}
                          </details>
                        )}
                      </div>
                    ))}
                    {line(clinch.nextWeek ? 'Alive, can’t clinch this week' : 'Missed', alive)}
                    {line(key === 'berth' ? 'Eliminated' : 'Out of reach', out)}
                  </div>
                )
              })}
            </div>
            <p style={{ color: muted, fontSize: '11px', marginTop: '10px' }}>
              Ties on record go to head-to-head (only if the tied teams have all met the same number of times), then points for. Points margins are from today’s totals. <a href="/stats#tiebreakers" style={{ color: accent }}>Full tiebreaker rules and examples</a>
            </p>
          </div>
        )}

        {/* ── SECTION: THIS WEEK'S MATCHUPS ── */}
        {thisWeekMatchups.games.length > 0 && (
          <div style={{ marginBottom: '64px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
              <SectionLabel>Week {thisWeekMatchups.week} Matchups</SectionLabel>
              <a href="/scoreboard" style={{ fontSize: '11px', letterSpacing: '0.1em', textTransform: 'uppercase', color: muted, textDecoration: 'none', border: `1px solid ${border}`, padding: '6px 14px' }}>
                Live Scoreboard →
              </a>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', background: border }}>
              {thisWeekMatchups.games.map(g => {
                const played = (g.home_score ?? 0) > 0 || (g.away_score ?? 0) > 0
                return (
                  <div key={g.id} style={{ background: cardBg, padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: "'Playfair Display', serif", fontSize: '15px', color: text }}>
                      {g.home_team?.manager?.name || g.home_team?.team_name} <span style={{ color: muted, fontSize: '12px' }}>vs</span> {g.away_team?.manager?.name || g.away_team?.team_name}
                    </span>
                    <span style={{ fontSize: '13px', color: played ? text : muted, fontWeight: played ? '600' : '400' }}>
                      {played ? `${g.home_score?.toFixed(1)} – ${g.away_score?.toFixed(1)}` : 'Not yet played'}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* ── SECTION: BETTING LINES ── */}
        {sbGames.length > 0 && (
          <div style={{ marginBottom: '64px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
              <SectionLabel>Week {sbGames[0]?.week} Betting Lines</SectionLabel>
              <a href="/sportsbook" style={{ fontSize: '11px', letterSpacing: '0.1em', textTransform: 'uppercase', color: muted, textDecoration: 'none', border: `1px solid ${border}`, padding: '6px 14px' }}>
                Full Sportsbook →
              </a>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', background: border }}>
              {sbGames.map(game => (
                <div key={game.id} style={{ background: cardBg, padding: '16px 20px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                    <span style={{ fontFamily: "'Playfair Display', serif", fontSize: '15px', color: text }}>
                      {game.team_a} vs {game.team_b}
                    </span>
                    {game.is_locked && (
                      <span style={{ fontSize: '10px', letterSpacing: '0.12em', textTransform: 'uppercase', color: muted, border: `1px solid ${border}`, padding: '2px 6px' }}>Locked</span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
                    {game.spread != null && (
                      <div>
                        <div style={{ fontSize: '9px', letterSpacing: '0.15em', textTransform: 'uppercase', color: muted, marginBottom: '6px' }}>Spread</div>
                        <div style={{ fontSize: '13px', color: text }}>
                          {game.team_a} {game.spread > 0 ? `+${game.spread}` : game.spread}
                          <span style={{ color: muted, fontSize: '11px' }}> (-110)</span>
                        </div>
                        <div style={{ fontSize: '13px', color: text }}>
                          {game.team_b} {game.spread < 0 ? `+${Math.abs(game.spread)}` : `-${game.spread}`}
                          <span style={{ color: muted, fontSize: '11px' }}> (-110)</span>
                        </div>
                      </div>
                    )}
                    {game.over_under != null && (
                      <div>
                        <div style={{ fontSize: '9px', letterSpacing: '0.15em', textTransform: 'uppercase', color: muted, marginBottom: '6px' }}>Over / Under</div>
                        <div style={{ fontSize: '13px', color: text }}>O {game.over_under}<span style={{ color: muted, fontSize: '11px' }}> (-110)</span></div>
                        <div style={{ fontSize: '13px', color: text }}>U {game.over_under}<span style={{ color: muted, fontSize: '11px' }}> (-110)</span></div>
                      </div>
                    )}
                    <div>
                      <div style={{ fontSize: '9px', letterSpacing: '0.15em', textTransform: 'uppercase', color: muted, marginBottom: '6px' }}>Moneyline</div>
                      <div style={{ fontSize: '13px', color: text }}>
                        {game.team_a} <span style={{ color: game.ml_a > 0 ? green : red, fontWeight: '500' }}>{game.ml_a > 0 ? `+${game.ml_a}` : game.ml_a}</span>
                      </div>
                      <div style={{ fontSize: '13px', color: text }}>
                        {game.team_b} <span style={{ color: game.ml_b > 0 ? green : red, fontWeight: '500' }}>{game.ml_b > 0 ? `+${game.ml_b}` : game.ml_b}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── SECTION: NFL GAMES THIS WEEK ── */}
        {scheduleWeek != null && (
          <div style={{ marginBottom: '64px' }}>
            <SectionLabel>{`NFL Week ${scheduleWeek}`}</SectionLabel>
            <select
              value={scheduleWeek}
              onChange={e => setScheduleWeek(Number(e.target.value))}
              style={{ background: cardBg, border: `1px solid ${border}`, color: text, padding: '7px 12px', fontSize: '12px', fontFamily: "'Inter', sans-serif", outline: 'none', marginBottom: '12px' }}
            >
              {Array.from({ length: 18 }, (_, i) => i + 1).map(w => (
                <option key={w} value={w}>{`Week ${w}${w === currentWeek ? ' (current)' : ''}`}</option>
              ))}
            </select>
            {nflLoading ? (
              <p style={{ color: muted, fontSize: '13px' }}>Loading the NFL schedule…</p>
            ) : nflGames.length === 0 ? (
              <p style={{ color: muted, fontSize: '13px' }}>No games found for this week.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', background: border }}>
                {nflGames.map(g => {
                  const kickoff = g.date ? new Date(g.date) : null
                  return (
                    <div key={g.id} style={{ background: cardBg, padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                      <span style={{ fontFamily: "'Playfair Display', serif", fontSize: '15px', color: text }}>
                        {g.away?.abbreviation || g.away?.name} <span style={{ color: muted, fontSize: '12px' }}>@</span> {g.home?.abbreviation || g.home?.name}
                      </span>
                      <span style={{ fontSize: '12px', color: muted, textAlign: 'right' }}>
                        {g.state === 'post' && g.home?.score != null
                          ? `Final ${g.away?.score}–${g.home?.score}`
                          : g.state === 'in'
                          ? g.statusDetail || 'In progress'
                          : kickoff
                          ? kickoff.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
                          : '—'}
                        {g.broadcast && <span style={{ marginLeft: '8px' }}>· {g.broadcast}</span>}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ── SECTION: ROSTERS ── */}
        {teams.length > 0 && (() => {
          const rosterPosColor = pos => ({ QB: '#4285F4', RB: '#34A853', WR: '#FBBC04', TE: '#EA4335', K: '#46BDC6', 'D/ST': '#7BAAF7' }[pos] || muted)
          const sortedTeams = [...teams].sort((a, b) => (a.manager?.name || '').localeCompare(b.manager?.name || ''))
          const activeTeam = teams.find(t => t.id === rosterTeamId) || sortedTeams[0]
          const entries = weekEntries(rosterEntries, activeTeam?.id, rosterWeek, latestRoster)
          const lineup = projectedWeekLineup(entries, rosterWeek)
          const seasonFpts = arr => arr.reduce((s, e) => s + statsFor(e).total, 0)
          const seasonAvg = arr => arr.reduce((s, e) => s + (statsFor(e).avg || 0), 0)
          const weekPtsTotal = arr => arr.reduce((s, e) => s + (e.stats?.actual?.[rosterWeek] ?? 0), 0)

          const gridCols = effectiveMobile ? '50px 1fr 50px' : '56px 1fr 55px 55px 70px 55px 60px'

          const rHeader = () => (
            <div style={{ display: 'grid', gridTemplateColumns: gridCols, padding: '8px 14px', borderBottom: `1px solid ${border}`, background: cardBg }}>
              <span style={{ fontSize: '9px', letterSpacing: '0.1em', textTransform: 'uppercase', color: muted }}>Slot</span>
              <span style={{ fontSize: '9px', letterSpacing: '0.1em', textTransform: 'uppercase', color: muted }}>Player</span>
              <span style={{ fontSize: '9px', letterSpacing: '0.1em', textTransform: 'uppercase', color: muted, textAlign: 'right' }}>Proj</span>
              {!effectiveMobile && <span style={{ fontSize: '9px', letterSpacing: '0.1em', textTransform: 'uppercase', color: muted, textAlign: 'right' }}>Points</span>}
              {!effectiveMobile && <span style={{ fontSize: '9px', letterSpacing: '0.1em', textTransform: 'uppercase', color: muted, textAlign: 'right' }}>Season FPTS</span>}
              {!effectiveMobile && <span style={{ fontSize: '9px', letterSpacing: '0.1em', textTransform: 'uppercase', color: muted, textAlign: 'right' }}>Avg</span>}
              {!effectiveMobile && <span style={{ fontSize: '9px', letterSpacing: '0.1em', textTransform: 'uppercase', color: muted, textAlign: 'right' }}>Pos Rk</span>}
            </div>
          )

          const rRow = (e, i, slot) => {
            const weekPts = e.stats?.actual?.[rosterWeek] ?? null
            const stats = statsFor(e)
            const posRank = posRankMap[e.id]
            return (
              <div key={e.id} style={{ display: 'grid', gridTemplateColumns: gridCols, alignItems: 'center', padding: '9px 14px', borderBottom: `1px solid ${border}`, background: i % 2 === 0 ? 'transparent' : rowAlt }}>
                <span style={{ fontSize: '9px', fontWeight: '700', letterSpacing: '0.06em', color: rosterPosColor(slot === 'FLEX' ? e.player?.position : slot), background: rosterPosColor(slot === 'FLEX' ? e.player?.position : slot) + '18', padding: '2px 5px', textAlign: 'center', width: 'fit-content' }}>
                  {slot}
                </span>
                <span style={{ fontFamily: "'Playfair Display', serif", fontSize: '13px', color: text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: '8px' }}>
                  {e.player?.name || '—'}
                </span>
                <span style={{ fontSize: '12px', fontWeight: '500', color: text, textAlign: 'right' }}>{e.proj != null ? e.proj.toFixed(1) : '—'}</span>
                {!effectiveMobile && <span style={{ fontSize: '12px', color: text, textAlign: 'right' }}>{weekPts != null ? weekPts.toFixed(1) : '—'}</span>}
                {!effectiveMobile && <span style={{ fontSize: '12px', color: muted, textAlign: 'right' }}>{stats.weeksPlayed > 0 ? stats.total.toFixed(1) : '—'}</span>}
                {!effectiveMobile && <span style={{ fontSize: '12px', color: muted, textAlign: 'right' }}>{stats.avg != null ? stats.avg.toFixed(1) : '—'}</span>}
                {!effectiveMobile && <span style={{ fontSize: '12px', color: muted, textAlign: 'right' }}>{posRank ? `${e.player?.position}${posRank}` : '—'}</span>}
              </div>
            )
          }

          const rTotals = (label, projTotal, pointsTotal, fptsTotal, avgTotal) => (
            <div style={{ display: 'grid', gridTemplateColumns: gridCols, alignItems: 'center', padding: '9px 14px', background: d ? 'rgba(255,255,255,0.03)' : 'rgba(13,33,82,0.04)' }}>
              <span />
              <span style={{ fontSize: '10px', letterSpacing: '0.12em', textTransform: 'uppercase', color: muted }}>{label}</span>
              <span style={{ fontSize: '13px', fontWeight: '700', color: gold, textAlign: 'right' }}>{projTotal.toFixed(1)}</span>
              {!effectiveMobile && <span style={{ fontSize: '12px', fontWeight: '600', color: text, textAlign: 'right' }}>{pointsTotal.toFixed(1)}</span>}
              {!effectiveMobile && <span style={{ fontSize: '12px', color: muted, textAlign: 'right' }}>{fptsTotal.toFixed(1)}</span>}
              {!effectiveMobile && <span style={{ fontSize: '12px', color: muted, textAlign: 'right' }}>{avgTotal.toFixed(1)}</span>}
              {!effectiveMobile && <span />}
            </div>
          )

          return (
            <div style={{ marginBottom: '64px' }}>
              <SectionLabel id="rosters">Rosters</SectionLabel>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '20px' }}>
                <select value={activeTeam?.id || ''} onChange={e => setRosterTeamId(e.target.value)} style={{ background: d ? '#2b3242' : '#e8e4dc', border: `1px solid ${border}`, color: text, padding: '8px 12px', fontSize: '13px', fontFamily: "'Inter', sans-serif", outline: 'none' }}>
                  {sortedTeams.map(t => <option key={t.id} value={t.id}>{t.manager?.name || t.team_name}</option>)}
                </select>
                <select value={rosterWeek} onChange={e => setRosterWeek(parseInt(e.target.value))} style={{ background: d ? '#2b3242' : '#e8e4dc', border: `1px solid ${border}`, color: text, padding: '8px 12px', fontSize: '13px', fontFamily: "'Inter', sans-serif", outline: 'none' }}>
                  {Array.from({ length: 17 }, (_, i) => i + 1).map(w => <option key={w} value={w}>Week {w}</option>)}
                </select>
              </div>

              {activeTeam && (
                <div>
                  <div style={{ padding: '10px 14px', fontSize: '11px', letterSpacing: '0.15em', textTransform: 'uppercase', color: muted, background: cardBg, borderBottom: `1px solid ${border}` }}>
                    {activeTeam.team_name} · Starters
                  </div>
                  {rHeader()}
                  {entries.length === 0 ? (
                    <div style={{ padding: '16px', fontSize: '12px', color: muted, borderBottom: `1px solid ${border}` }}>No roster on file.</div>
                  ) : (
                    <>
                      {lineup.starters.map((e, i) => rRow(e, i, e.slot))}
                      {rTotals('Starters Total', lineup.total, weekPtsTotal(lineup.starters), seasonFpts(lineup.starters), seasonAvg(lineup.starters))}

                      <div style={{ padding: '10px 14px', fontSize: '11px', letterSpacing: '0.15em', textTransform: 'uppercase', color: muted, background: cardBg, borderTop: `1px solid ${border}`, borderBottom: `1px solid ${border}` }}>
                        Bench
                      </div>
                      {rHeader()}
                      {lineup.bench.length === 0 ? (
                        <div style={{ padding: '16px', fontSize: '12px', color: muted, borderBottom: `1px solid ${border}` }}>No bench players.</div>
                      ) : (
                        <>
                          {lineup.bench.map((e, i) => rRow(e, i, e.player?.position))}
                          {rTotals('Bench Total', lineup.bench.reduce((s, e) => s + (e.proj || 0), 0), weekPtsTotal(lineup.bench), seasonFpts(lineup.bench), seasonAvg(lineup.bench))}
                        </>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })()}

        {/* ── SECTION 3: POWER RANKINGS ── */}
        {ranked.length > 0 && (
          <div style={{ marginBottom: '64px' }}>
            <SectionLabel id="power-rankings">Power Rankings</SectionLabel>
            <input
              value={powerTable.filterText}
              onChange={e => powerTable.setFilterText(e.target.value)}
              placeholder="Filter manager or team…"
              style={{ background: d ? '#2b3242' : '#e8e4dc', border: `1px solid ${border}`, color: text, padding: '8px 12px', fontSize: '13px', fontFamily: "'Inter', sans-serif", outline: 'none', width: '220px', marginBottom: '10px' }}
            />
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                <thead>
                  <tr style={{ background: cardBg }}>
                    <th style={hStyle('center')}>Rk</th>
                    <th style={sortHStyle()} {...powerTable.thSort('name', 'Manager')} />
                    {!effectiveMobile && <th style={sortHStyle()} {...powerTable.thSort('teamName', 'Team')} />}
                    <th style={sortHStyle('center')} {...powerTable.thSort('wins', 'W-L')} />
                    {!effectiveMobile && <th style={sortHStyle('right')} {...powerTable.thSort('pf', 'PF')} />}
                    {!effectiveMobile && <th style={sortHStyle('right')} {...powerTable.thSort('maxPf', 'Max PF')} />}
                    {!effectiveMobile && <th style={sortHStyle('right')} {...powerTable.thSort('pa', 'PA')} />}
                    {!effectiveMobile && <th style={sortHStyle('right')} {...powerTable.thSort('diff', 'Diff')} />}
                    <th style={sortHStyle('right')} {...powerTable.thSort('avgScore', 'Avg PPG')} />
                    {!effectiveMobile && <th style={sortHStyle('right')} {...powerTable.thSort('maxAvg', 'Max Avg')} />}
                    <th style={sortHStyle('right')} {...powerTable.thSort('allPlayWinPct', 'All-Play %')} />
                    {!effectiveMobile && <th style={sortHStyle('right')} {...powerTable.thSort('luckRaw', 'Luck')} />}
                    {!effectiveMobile && <th style={sortHStyle('right')} {...powerTable.thSort('startPct', 'Correct Start %')} />}
                    {!effectiveMobile && <th style={sortHStyle('right')} {...powerTable.thSort('sosAll', 'SOS')} />}
                    <th style={sortHStyle('right')} {...powerTable.thSort('powerScore', 'Power')} />
                    {!effectiveMobile && <th style={hStyle('right')}>Trend</th>}
                  </tr>
                </thead>
                <tbody>
                  {powerTable.rows.map((r, i) => {
                    const prev = prevRanked.findIndex(p => p.name === r.name)
                    const move = prev >= 0 ? prev - i : 0
                    const diff = parseFloat((r.pf - r.pa).toFixed(2))
                    return (
                      <tr key={r.name} style={{ background: i % 2 === 0 ? 'transparent' : rowAlt }}>
                        <td style={{ ...cStyle('center'), fontWeight: '700', color: i === 0 ? gold : muted }}>{i + 1}</td>
                        <td style={{ ...cStyle(), fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>{r.name}{clinchMark(r.id)}</td>
                        {!effectiveMobile && <td style={{ ...cStyle(), color: muted, fontSize: '12px' }}>{r.teamName}</td>}
                        <td style={cStyle('center')}>{r.wins}-{r.losses}</td>
                        {!effectiveMobile && <td style={cStyle('right')}>{r.pf.toFixed(2)}</td>}
                        {!effectiveMobile && <td style={{ ...cStyle('right'), color: muted }}>{r.maxPf != null ? r.maxPf.toFixed(2) : '—'}</td>}
                        {!effectiveMobile && <td style={cStyle('right')}>{r.pa.toFixed(2)}</td>}
                        {!effectiveMobile && (
                          <td style={{ ...cStyle('right'), color: diff >= 0 ? green : red, fontWeight: '500' }}>
                            {diff >= 0 ? '+' : ''}{diff}
                          </td>
                        )}
                        <td style={cStyle('right')}>{r.avgScore.toFixed(1)}</td>
                        {!effectiveMobile && <td style={{ ...cStyle('right'), color: muted }}>{r.maxAvg != null ? r.maxAvg.toFixed(1) : '—'}</td>}
                        <td style={cStyle('right')}>{(r.allPlayWinPct * 100).toFixed(1)}%</td>
                        {!effectiveMobile && (
                          <td style={{ ...cStyle('right'), color: r.luckRaw >= 0 ? green : red, fontWeight: '500' }}>
                            {r.luckRaw >= 0 ? '+' : ''}{r.luckRaw}
                          </td>
                        )}
                        {!effectiveMobile && <td style={cStyle('right')}>{r.startPct != null ? `${r.startPct}%` : '—'}</td>}
                        {!effectiveMobile && <td style={cStyle('right')}>{sosCell(r, 'sosAll')}</td>}
                        <td style={{ ...cStyle('right'), fontWeight: '600' }}>{r.powerScore != null ? r.powerScore.toFixed(1) : '—'}</td>
                        {!effectiveMobile && (
                          <td style={{ ...cStyle('right'), color: move > 0 ? green : move < 0 ? red : muted, fontWeight: '500' }}>
                            {prev < 0 ? '—' : move > 0 ? `▲${move}` : move < 0 ? `▼${Math.abs(move)}` : '—'}
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {clinchLegend}
          </div>
        )}

        {/* ── SECTION: STRENGTH OF SCHEDULE ── */}
        {rows.some(r => r.sosAll != null) && (
          <div style={{ marginBottom: '64px' }}>
            <SectionLabel id="sos">Strength of Schedule</SectionLabel>
            <p style={{ color: muted, fontSize: '12px', lineHeight: 1.6, marginBottom: '14px', maxWidth: '720px' }}>
              Average points per game of each team's opponents (leaving out their game against that team). Played = games so far, Left = rest of the regular season (adjusted for each opponent's NFL bye-week losses), Overall = both together. Higher is tougher; red is tougher than the league average, green is easier. Outlook is Left minus Played: negative means an easier road ahead. Opp Bye Drag is the total starting PPG the remaining opponents lose to byes.
            </p>
            <input
              value={sosTable.filterText}
              onChange={e => sosTable.setFilterText(e.target.value)}
              placeholder="Filter manager or team…"
              style={{ background: d ? '#2b3242' : '#e8e4dc', border: `1px solid ${border}`, color: text, padding: '8px 12px', fontSize: '13px', fontFamily: "'Inter', sans-serif", outline: 'none', width: '220px', marginBottom: '10px' }}
            />
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                <thead>
                  <tr style={{ background: cardBg }}>
                    <th style={hStyle('center')}>Rk</th>
                    <th style={sortHStyle()} {...sosTable.thSort('name', 'Manager')} />
                    {!effectiveMobile && <th style={sortHStyle()} {...sosTable.thSort('teamName', 'Team')} />}
                    <th style={sortHStyle('center')} {...sosTable.thSort('wins', 'W-L')} />
                    <th style={sortHStyle('right')} {...sosTable.thSort('sosPlayed', 'SOS Played')} />
                    <th style={sortHStyle('right')} {...sosTable.thSort('sosLeft', 'SOS Left')} />
                    <th style={sortHStyle('right')} {...sosTable.thSort('sosAll', 'Overall')} />
                    <th style={sortHStyle('right')} {...sosTable.thSort('sosOutlook', 'Outlook')} />
                    {!effectiveMobile && <th style={sortHStyle('right')} {...sosTable.thSort('sosByeDrag', 'Opp Bye Drag')} />}
                    {!effectiveMobile && <th style={sortHStyle('right')} {...sosTable.thSort('luckRaw', 'Luck')} />}
                  </tr>
                </thead>
                <tbody>
                  {sosTable.rows.map((r, i) => (
                    <tr key={r.name} style={{ background: i % 2 === 0 ? 'transparent' : rowAlt }}>
                      <td style={{ ...cStyle('center'), color: muted, fontWeight: '600' }}>{r.sosAllRank ?? '—'}</td>
                      <td style={{ ...cStyle(), fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>{r.name}</td>
                      {!effectiveMobile && <td style={{ ...cStyle(), color: muted, fontSize: '12px' }}>{r.teamName}</td>}
                      <td style={cStyle('center')}>{r.wins}-{r.losses}</td>
                      <td style={cStyle('right')}>{sosCell(r, 'sosPlayed')}</td>
                      <td style={cStyle('right')}>{sosCell(r, 'sosLeft')}</td>
                      <td style={{ ...cStyle('right'), fontWeight: '600' }}>{sosCell(r, 'sosAll')}</td>
                      <td style={{ ...cStyle('right'), color: r.sosOutlook == null ? muted : r.sosOutlook < 0 ? green : r.sosOutlook > 0 ? red : muted, fontWeight: '500' }}>
                        {r.sosOutlook == null ? '—' : `${r.sosOutlook > 0 ? '+' : ''}${r.sosOutlook.toFixed(1)}`}
                      </td>
                      {!effectiveMobile && <td style={{ ...cStyle('right'), color: muted }}>{r.sosByeDrag ? `−${r.sosByeDrag.toFixed(1)}` : '—'}</td>}
                      {!effectiveMobile && (
                        <td style={{ ...cStyle('right'), color: r.luckRaw >= 0 ? green : red, fontWeight: '500' }}>{r.luckRaw >= 0 ? '+' : ''}{r.luckRaw}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── SECTION: BYE WEEK SCHEDULE LUCK ── */}
        {byeImpact.length > 0 && (() => {
          const detail = byeImpact.find(r => r.id === byeTeamId) || byeTable.rows[0] || byeImpact[0]
          return (
            <div style={{ marginBottom: '64px' }}>
              <SectionLabel id="bye-weeks">Bye Week Schedule Luck</SectionLabel>
              <p style={{ fontSize: '12px', color: muted, marginBottom: '16px', maxWidth: '720px', lineHeight: 1.6 }}>
                Starting-lineup PPG each team's opponents lose to NFL byes across Weeks {byeFromWeek}–{REG_SEASON_WEEKS}. Only opponents count, so
                this measures the schedule rather than how strong a roster is. Starters are each roster's best lineup by season PPG today;
                "After bench" lets the next-best bench player fill in, which is what the bye really costs. Click a team for its week-by-week.
              </p>
              <input
                value={byeTable.filterText}
                onChange={e => byeTable.setFilterText(e.target.value)}
                placeholder="Filter manager or team…"
                style={{ background: d ? '#2b3242' : '#e8e4dc', border: `1px solid ${border}`, color: text, padding: '8px 12px', fontSize: '13px', fontFamily: "'Inter', sans-serif", outline: 'none', width: '220px', marginBottom: '10px' }}
              />
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                  <thead>
                    <tr style={{ background: cardBg }}>
                      <th style={hStyle('center')}>Rk</th>
                      <th style={sortHStyle()} {...byeTable.thSort('name', 'Manager')} />
                      {!effectiveMobile && <th style={sortHStyle()} {...byeTable.thSort('teamName', 'Team')} />}
                      <th style={sortHStyle('right')} {...byeTable.thSort('oppLost', 'Opp PPG Lost')} />
                      <th style={sortHStyle('right')} {...byeTable.thSort('oppEffective', 'After Bench')} />
                    </tr>
                  </thead>
                  <tbody>
                    {byeTable.rows.map((r, i) => (
                      <tr
                        key={r.id}
                        onClick={() => setByeTeamId(r.id)}
                        style={{ background: r.id === detail.id ? (d ? 'var(--fc-highlight)' : '#e3e9f4') : i % 2 === 0 ? 'transparent' : rowAlt, cursor: 'pointer' }}
                      >
                        <td style={{ ...cStyle('center'), fontWeight: '700', color: i === 0 ? gold : muted }}>{i + 1}</td>
                        <td style={{ ...cStyle(), fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>{r.name}</td>
                        {!effectiveMobile && <td style={{ ...cStyle(), color: muted, fontSize: '12px' }}>{r.teamName}</td>}
                        <td style={{ ...cStyle('right'), fontWeight: '600', color: r.oppLost > 0 ? green : muted }}>{r.oppLost.toFixed(1)}</td>
                        <td style={{ ...cStyle('right'), color: muted }}>{r.oppEffective.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, margin: '28px 0 10px' }}>
                {detail.name} — week by week
              </p>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                  <thead>
                    <tr style={{ background: cardBg }}>
                      <th style={hStyle('center')}>Wk</th>
                      <th style={hStyle()}>Opponent</th>
                      {!effectiveMobile && <th style={hStyle()}>NFL Byes</th>}
                      <th style={hStyle()}>Opponent Starters Out</th>
                      <th style={hStyle('right')}>PPG Lost</th>
                      <th style={hStyle('right')}>After Bench</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.weeks.map((w, i) => (
                      <tr key={w.week} style={{ background: i % 2 === 0 ? 'transparent' : rowAlt }}>
                        <td style={{ ...cStyle('center'), color: muted }}>{w.week}</td>
                        <td style={{ ...cStyle(), fontFamily: "'Playfair Display', serif", fontSize: '14px' }}>{w.oppName}</td>
                        {!effectiveMobile && <td style={{ ...cStyle(), color: muted, fontSize: '12px' }}>{w.byeTeams.length ? w.byeTeams.join(', ') : 'none'}</td>}
                        <td style={{ ...cStyle(), whiteSpace: 'normal', fontSize: '12px', color: w.oppPlayers.length ? text : muted }}>
                          {w.oppPlayers.length ? w.oppPlayers.map(p => `${p.name} (${p.ppg.toFixed(1)})`).join(', ') : '—'}
                        </td>
                        <td style={{ ...cStyle('right'), fontWeight: '600', color: w.oppLost > 0 ? green : muted }}>{w.oppLost > 0 ? w.oppLost.toFixed(1) : '—'}</td>
                        <td style={{ ...cStyle('right'), color: muted }}>{w.oppEffective > 0 ? w.oppEffective.toFixed(1) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        })()}

        {/* ── SECTION 4: LJ INDEX ── */}
        {ljRanked.length > 0 && (
          <div style={{ marginBottom: '64px' }}>
            <SectionLabel id="lj-index">LJ Index — All-Play Win %</SectionLabel>
            {ljPlotData.length > 0 && (() => {
              const W = effectiveMobile ? 380 : 760
              const H = effectiveMobile ? 310 : 500
              const PAD = { top: 26, right: 20, bottom: 44, left: effectiveMobile ? 45 : 60 }
              const chartW = W - PAD.left - PAD.right
              const chartH = H - PAD.top - PAD.bottom
              // Both axes are percentage-point values. Each is fitted to the
              // data: its limit is the largest absolute value rounded up to the next 10, so
              // the bubbles use the whole plot instead of bunching up in the
              // middle of a fixed -100%..100% grid. Gridlines/labels are only
              // drawn at round steps inside that range.
              const fitMax = key => Math.max(10, Math.ceil(Math.max(...ljPlotData.map(r => Math.abs(r[key]))) / 10) * 10)
              const xMax = fitMax('x')
              const yMax = fitMax('y')
              const clampTo = (v, m) => Math.max(-m, Math.min(m, v))
              const toSvgX = x => PAD.left + ((clampTo(x, xMax) + xMax) / (2 * xMax)) * chartW
              const toSvgY = y => PAD.top + ((yMax - clampTo(y, yMax)) / (2 * yMax)) * chartH
              const minBubble = effectiveMobile ? 11 : 16
              const maxBubble = effectiveMobile ? 20 : 29
              const axisColor = d ? 'rgba(255,255,255,0.2)' : 'rgba(13,33,82,0.25)'
              const gridColor = d ? 'rgba(255,255,255,0.06)' : 'rgba(13,33,82,0.08)'
              const ticksFor = m => {
                const step = [1, 2, 5, 10, 20, 25, 50].find(st => (2 * m) / st <= 8) || 50
                const ticks = []
                for (let v = -Math.floor(m / step) * step; v <= m; v += step) ticks.push(v)
                return ticks
              }
              const xTicks = ticksFor(xMax)
              const yTicks = ticksFor(yMax)
              return (
                <div style={{ marginBottom: '24px', overflowX: 'auto' }}>
                  <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: `${W}px`, height: 'auto', display: 'block', overflow: 'visible' }}>
                    <rect x={toSvgX(0)} y={PAD.top} width={chartW - (toSvgX(0) - PAD.left)} height={chartH / 2} fill={d ? 'rgba(110,231,183,0.04)' : 'rgba(13,110,63,0.03)'} />
                    <rect x={PAD.left} y={PAD.top} width={toSvgX(0) - PAD.left} height={chartH / 2} fill={d ? 'rgba(147,197,253,0.04)' : 'rgba(30,58,138,0.03)'} />
                    <rect x={toSvgX(0)} y={toSvgY(0)} width={chartW - (toSvgX(0) - PAD.left)} height={chartH / 2} fill={d ? 'rgba(252,211,77,0.04)' : 'rgba(146,64,14,0.03)'} />
                    <rect x={PAD.left} y={toSvgY(0)} width={toSvgX(0) - PAD.left} height={chartH / 2} fill={d ? 'rgba(248,113,113,0.04)' : 'rgba(155,28,28,0.03)'} />
                    {xTicks.map(v => (
                      <g key={`x${v}`}>
                        <line x1={toSvgX(v)} y1={PAD.top} x2={toSvgX(v)} y2={PAD.top + chartH} stroke={v === 0 ? axisColor : gridColor} strokeWidth={v === 0 ? 1.5 : 1} />
                        <text x={toSvgX(v)} y={PAD.top + chartH + 16} textAnchor="middle" fontSize={effectiveMobile ? '9' : '11'} fill={muted} fontFamily="Inter, sans-serif">{v}%</text>
                      </g>
                    ))}
                    {yTicks.map(v => (
                      <g key={`y${v}`}>
                        <line x1={PAD.left} y1={toSvgY(v)} x2={PAD.left + chartW} y2={toSvgY(v)} stroke={v === 0 ? axisColor : gridColor} strokeWidth={v === 0 ? 1.5 : 1} />
                        <text x={PAD.left - 6} y={toSvgY(v) + 4} textAnchor="end" fontSize={effectiveMobile ? '9' : '11'} fill={muted} fontFamily="Inter, sans-serif">{v}%</text>
                      </g>
                    ))}
                    <text x={PAD.left + chartW / 2} y={H - 4} textAnchor="middle" fontSize={effectiveMobile ? '9' : '11'} fill={muted} fontFamily="Inter, sans-serif" letterSpacing="1.5">ALL-PLAY WIN %</text>
                    <text x={10} y={PAD.top + chartH / 2} textAnchor="middle" fontSize={effectiveMobile ? '9' : '11'} fill={muted} fontFamily="Inter, sans-serif" letterSpacing="1.5" transform={`rotate(-90, 10, ${PAD.top + chartH / 2})`}>LUCK</text>
                    {(() => {
                      const items = ljPlotData.map((r, i) => ({
                        r, i,
                        cx: toSvgX(r.x),
                        cy: toSvgY(r.y),
                        radius: minBubble + r.powerNorm * (maxBubble - minBubble),
                        color: MANAGER_COLORS[r.slug] || '#888',
                      }))
                      // An exact All-Play Win%/luck tie puts two+ teams at
                      // the literal same point, hiding one bubble behind
                      // another -- group anything within a few px and split
                      // it into equal wedges (a yin-yang for the common
                      // two-way case) instead.
                      const COLLISION_PX = 8
                      const used = new Set()
                      const clusters = []
                      items.forEach((item, idx) => {
                        if (used.has(idx)) return
                        const cluster = [item]
                        used.add(idx)
                        items.forEach((other, j) => {
                          if (used.has(j)) return
                          if (Math.hypot(other.cx - item.cx, other.cy - item.cy) < COLLISION_PX) {
                            cluster.push(other)
                            used.add(j)
                          }
                        })
                        clusters.push(cluster)
                      })
                      return clusters.map((cluster, ci) => {
                        if (cluster.length === 1) {
                          const { r, i, cx, cy, radius, color } = cluster[0]
                          return (
                            <g key={r.name || i} style={{ cursor: 'pointer' }} onMouseEnter={() => setLjTip(r)} onMouseLeave={() => setLjTip(null)}>
                              <circle cx={cx} cy={cy} r={radius} fill={color} fillOpacity={0.85} stroke={d ? 'rgba(0,0,0,0.4)' : 'rgba(255,255,255,0.6)'} strokeWidth={1.5} />
                              <text x={cx} y={cy + 3} textAnchor="middle" fontSize={effectiveMobile ? '7.5' : '9'} fill="white" fontFamily="Inter, sans-serif" fontWeight="600" style={{ pointerEvents: 'none' }}>
                                {r.name?.split('/')[0]?.split(' ')[0]}
                              </text>
                            </g>
                          )
                        }
                        const cx = cluster.reduce((s, it) => s + it.cx, 0) / cluster.length
                        const cy = cluster.reduce((s, it) => s + it.cy, 0) / cluster.length
                        const radius = Math.max(...cluster.map(it => it.radius))
                        const n = cluster.length
                        return (
                          <g key={`cluster-${ci}`}>
                            {cluster.map((item, k) => {
                              const a0 = (k / n) * 2 * Math.PI
                              const a1 = ((k + 1) / n) * 2 * Math.PI
                              const x0 = cx + radius * Math.sin(a0), y0 = cy - radius * Math.cos(a0)
                              const x1 = cx + radius * Math.sin(a1), y1 = cy - radius * Math.cos(a1)
                              const largeArc = (a1 - a0) > Math.PI ? 1 : 0
                              const mid = (a0 + a1) / 2
                              const lx = cx + radius * 0.58 * Math.sin(mid)
                              const ly = cy - radius * 0.58 * Math.cos(mid) + 3
                              return (
                                <g key={item.r.name || item.i} style={{ cursor: 'pointer' }} onMouseEnter={() => setLjTip(item.r)} onMouseLeave={() => setLjTip(null)}>
                                  <path d={`M ${cx} ${cy} L ${x0} ${y0} A ${radius} ${radius} 0 ${largeArc} 1 ${x1} ${y1} Z`}
                                    fill={item.color} fillOpacity={0.85} stroke={d ? 'rgba(0,0,0,0.4)' : 'rgba(255,255,255,0.6)'} strokeWidth={1.5} />
                                  <text x={lx} y={ly} textAnchor="middle" fontSize={effectiveMobile ? '7' : '8'} fill="white" fontFamily="Inter, sans-serif" fontWeight="600" style={{ pointerEvents: 'none' }}>
                                    {item.r.name?.split('/')[0]?.split(' ')[0]}
                                  </text>
                                </g>
                              )
                            })}
                          </g>
                        )
                      })
                    })()}
                    {ljTip && (
                      <SvgTip W={W} H={H} d={d} border={border} text={text} muted={muted} lines={[
                        { text: ljTip.name },
                        { text: `Record: ${ljTip.wins}-${ljTip.losses}` },
                        { text: `All-Play Win%: ${ljTip.allPlayWinPct}%` },
                        { text: `Luck: ${ljTip.luckRaw > 0 ? '+' : ''}${ljTip.luckRaw} wins` },
                        { text: `Avg PPG: ${ljTip.avgScore}` },
                      ]} />
                    )}
                  </svg>
                  <p style={{ color: muted, fontSize: '11px', marginTop: '8px' }}>All-Play Win% vs Luck · bubble size = power score · axes fitted to the data (largest value rounded up to the next 10%) and centered at league average</p>
                </div>
              )
            })()}
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                <thead>
                  <tr style={{ background: cardBg }}>
                    <th style={hStyle('center')}>Rk</th>
                    <th style={hStyle()}>Manager</th>
                    <th style={hStyle('center')}>W-L</th>
                    <th style={hStyle('right')}>All-Play %</th>
                    <th style={hStyle('right')}>All-Play W</th>
                    <th style={hStyle('right')}>Luck</th>
                    <th style={hStyle('right')}>Avg PPG</th>
                    <th style={hStyle('right')}>SOS Played</th>
                    <th style={hStyle('right')}>SOS Left</th>
                  </tr>
                </thead>
                <tbody>
                  {ljRanked.map((r, i) => (
                    <tr key={r.name} style={{ background: i % 2 === 0 ? 'transparent' : rowAlt }}>
                      <td style={{ ...cStyle('center'), fontWeight: '700', color: i === 0 ? gold : muted }}>{i + 1}</td>
                      <td style={{ ...cStyle(), fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>{r.name}</td>
                      <td style={cStyle('center')}>{r.wins}-{r.losses}</td>
                      <td style={{ ...cStyle('right'), fontWeight: '600' }}>{(r.allPlayWinPct * 100).toFixed(1)}%</td>
                      <td style={cStyle('right')}>{r.allPlaySum.toFixed(1)}</td>
                      <td style={{ ...cStyle('right'), color: r.luckRaw > 0 ? green : r.luckRaw < 0 ? red : muted, fontWeight: '500' }}>
                        {r.luckRaw > 0 ? '+' : ''}{r.luckRaw}
                      </td>
                      <td style={cStyle('right')}>{r.avgScore.toFixed(1)}</td>
                      <td style={cStyle('right')}>{sosCell(r, 'sosPlayed')}</td>
                      <td style={cStyle('right')}>{sosCell(r, 'sosLeft')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p style={{ color: muted, fontSize: '11px', marginTop: '8px', lineHeight: 1.6 }}>SOS = average PPG of opponents faced (Played) or still to face (Left); red is tougher than the league average. A lucky team with a soft Played SOS and a tougher Left SOS should expect that luck to come back down.</p>
            </div>
          </div>
        )}

        {/* ── SECTION 5: SUPERLATIVES ── */}
        {superlatives && (() => {
          const C = { green: '#34A853', blue: '#4285F4', gold: '#FBBC04', red: '#EA4335', teal: '#46BDC6', purple: '#9B72CB', orange: '#F4811F' }
          const sg = n => (n >= 0 ? '+' : '') + n
          const sl = superlatives
          // [icon + label, manager, big number, caption, colour] -- one tile each, grouped by theme.
          const groups = [
            { title: 'Scoring', color: C.green, tiles: [
              sl.highScore && ['🔥 High score', sl.highScore.name, sl.highScore.score?.toFixed(1), `Week ${sl.highScore.week} · ${sl.highScore.won ? 'Won' : 'Still lost'}`, C.green],
              sl.lowScore && ['💀 Low score', sl.lowScore.name, sl.lowScore.score?.toFixed(1), `Week ${sl.lowScore.week} · ${sl.lowScore.won ? 'Still won' : 'Lost'}`, C.red],
              sl.highLoss && ['🏆 Best loss', sl.highLoss.name, sl.highLoss.score?.toFixed(1), `Week ${sl.highLoss.week} · lost to ${sl.highLoss.oppScore?.toFixed(1)}`, C.gold],
              sl.mostPF && ['📊 Most PF', sl.mostPF.name, sl.mostPF.pf?.toFixed(1), `${sl.mostPF.avgScore?.toFixed(1)} PPG`, C.teal],
              sl.mostPA && ['🥶 Most PA', sl.mostPA.name, sl.mostPA.pa?.toFixed(1), 'most points allowed', C.orange],
            ] },
            { title: 'Matchups', color: C.blue, tiles: [
              sl.biggestWin && ['📈 Biggest win', `${sl.biggestWin.winner} def. ${sl.biggestWin.loser}`, sl.biggestWin.margin, `${sl.biggestWin.winScore?.toFixed(2)} – ${sl.biggestWin.loseScore?.toFixed(2)} · Wk ${sl.biggestWin.week}`, C.blue],
              sl.closestGame && ['😰 Closest game', `${sl.closestGame.winner} def. ${sl.closestGame.loser}`, sl.closestGame.margin, `${sl.closestGame.winScore?.toFixed(2)} – ${sl.closestGame.loseScore?.toFixed(2)} · Wk ${sl.closestGame.week}`, C.purple],
            ] },
            { title: 'Standings & streaks', color: C.gold, tiles: [
              sl.leader && ['👑 Season leader', sl.leader.name, `${sl.leader.wins}-${sl.leader.losses}`, `${sl.leader.pf?.toFixed(1)} PF`, C.gold],
              sl.basement && ['🗑️ Basement', sl.basement.name, `${sl.basement.wins}-${sl.basement.losses}`, `${sl.basement.pf?.toFixed(1)} PF`, C.red],
              ['⚡ Hot streak', sl.hotStreak ? sl.hotStreak.name : 'No active streak', sl.hotStreak ? `${sl.hotStreak.streak}W` : '—', sl.hotStreak ? 'straight wins' : '', C.green],
              ['❄️ Cold streak', sl.coldStreak ? sl.coldStreak.name : 'No active streak', sl.coldStreak ? `${sl.coldStreak.streak}L` : '—', sl.coldStreak ? 'straight losses' : '', C.blue],
            ] },
            { title: 'Luck & consistency', color: C.purple, tiles: [
              sl.luckiest && ['🍀 Luckiest', sl.luckiest.name, sg(sl.luckiest.luckRaw), `wins above all-play expectation · ${(sl.luckiest.allPlayWinPct * 100).toFixed(1)}% all-play`, C.purple],
              sl.unluckiest && ['😩 Unluckiest', sl.unluckiest.name, sg(sl.unluckiest.luckRaw), `wins below all-play expectation · ${(sl.unluckiest.allPlayWinPct * 100).toFixed(1)}% all-play`, C.red],
              sl.mostLuckyWeek && ['🍀 Luckiest week', sl.mostLuckyWeek.name, sl.mostLuckyWeek.score?.toFixed(1), `Week ${sl.mostLuckyWeek.week} · won despite a poor all-play`, C.green],
              sl.mostUnluckyWeek && ['😤 Unluckiest week', sl.mostUnluckyWeek.name, sl.mostUnluckyWeek.score?.toFixed(1), `Week ${sl.mostUnluckyWeek.week} · lost despite a strong all-play`, C.red],
              sl.medianMan && ['🎯 Median man', sl.medianMan.name, sl.medianMan.avgScore?.toFixed(1), 'PPG, closest to the league median', C.teal],
              sl.mostConsistent && ['🏹 Most consistent', sl.mostConsistent.name, sl.mostConsistent.std, `std dev · ${sl.mostConsistent.avgScore?.toFixed(1)} PPG`, C.green],
              sl.mostVolatile && ['🎢 Boom or bust', sl.mostVolatile.name, sl.mostVolatile.std, `std dev · ${sl.mostVolatile.avgScore?.toFixed(1)} PPG`, C.orange],
            ] },
            { title: 'Power & lineups', color: C.orange, tiles: [
              sl.prLeader && ['🔝 Power #1', sl.prLeader.name, sl.prLeader.powerScore?.toFixed(1), 'power score', C.gold],
              ['📈 Power rise', sl.prRise ? sl.prRise.name : '—', sl.prRise && sl.prRise.move > 0 ? `▲${sl.prRise.move}` : '—', sl.prRise && sl.prRise.move > 0 ? `${ordinal(sl.prRise.from)} → ${ordinal(sl.prRise.to)}` : 'needs 2+ weeks', C.green],
              ['📉 Power drop', sl.prDrop ? sl.prDrop.name : '—', sl.prDrop && sl.prDrop.move < 0 ? `▼${Math.abs(sl.prDrop.move)}` : '—', sl.prDrop && sl.prDrop.move < 0 ? `${ordinal(sl.prDrop.from)} → ${ordinal(sl.prDrop.to)}` : 'needs 2+ weeks', C.red],
              ['🎯 Best starter', sl.bestStarter?.name || '—', sl.bestStarter ? `${sl.bestStarter.startPct}%` : '—', 'correct start %', C.teal],
              ['🪑 Worst starter', sl.worstStarter?.name || '—', sl.worstStarter ? `${sl.worstStarter.startPct}%` : '—', 'correct start %', C.orange],
            ] },
          ]
          return (
            <div style={{ marginBottom: '64px' }}>
              <SectionLabel>Season Superlatives</SectionLabel>
              {groups.map(g => (
                <div key={g.title} style={{ marginBottom: '28px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                    <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: g.color, flexShrink: 0 }} />
                    <span style={{ fontSize: '11px', letterSpacing: '0.22em', textTransform: 'uppercase', color: text, fontWeight: 600 }}>{g.title}</span>
                    <span style={{ flex: 1, height: '1px', background: border }} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? 'repeat(2, 1fr)' : 'repeat(auto-fill, minmax(230px, 1fr))', gap: '10px' }}>
                    {g.tiles.filter(Boolean).map(([label, who, big, sub, color]) => (
                      <div key={label} style={{ background: `linear-gradient(160deg, ${color}26, ${color}0a)`, borderTop: `3px solid ${color}`, padding: '16px 18px', minWidth: 0 }}>
                        <div style={{ fontSize: '10px', letterSpacing: '0.16em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>{label}</div>
                        <div style={{ fontFamily: "'Playfair Display', serif", fontWeight: 700, fontSize: effectiveMobile ? '26px' : '34px', color, lineHeight: 1.05 }}>{big}</div>
                        <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '15px', color: text, margin: '8px 0 3px', lineHeight: 1.3 }}>{who}</div>
                        {sub && <div style={{ fontSize: '11px', color: muted, lineHeight: 1.5 }}>{sub}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        })()}

        {/* ── SECTION 6: WEEKLY RECAP GENERATOR ── */}
        {weeks.length > 0 && (
          <div style={{ marginBottom: '64px' }}>
            <SectionLabel>Weekly Recap Generator</SectionLabel>
            <p style={{ fontSize: '12px', color: muted, marginBottom: '20px' }}>Pick a week and copy the formatted recap to paste in your group chat.</p>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '20px' }}>
              <select
                value={recapWeek || ''}
                onChange={e => { setRecapWeek(parseInt(e.target.value)); setSummary('') }}
                style={{ background: d ? '#2b3242' : '#e8e4dc', border: `1px solid ${border}`, color: text, padding: '8px 14px', fontSize: '13px', fontFamily: "'Inter', sans-serif", outline: 'none', cursor: 'pointer' }}
              >
                <option value="">Select week…</option>
                {weeks.map(w => <option key={w} value={w}>Week {w}</option>)}
              </select>
              <button
                onClick={() => generateSummary(recapWeek)}
                disabled={!recapWeek}
                style={{ background: text, color: bg, border: 'none', padding: '10px 24px', cursor: recapWeek ? 'pointer' : 'not-allowed', fontSize: '12px', letterSpacing: '0.12em', textTransform: 'uppercase', fontFamily: "'Inter', sans-serif", fontWeight: '500', opacity: recapWeek ? 1 : 0.4 }}
              >
                Generate
              </button>
            </div>
            {summary && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '11px', color: muted, letterSpacing: '0.1em', textTransform: 'uppercase' }}>Ready to copy</span>
                  <button
                    onClick={() => { navigator.clipboard.writeText(summary); setCopied(true); setTimeout(() => setCopied(false), 2000) }}
                    style={{ background: copied ? green : text, color: bg, border: 'none', padding: '8px 20px', cursor: 'pointer', fontSize: '11px', letterSpacing: '0.1em', textTransform: 'uppercase', fontFamily: "'Inter', sans-serif", fontWeight: '500', transition: 'background 0.2s' }}
                  >
                    {copied ? '✓ Copied!' : 'Copy'}
                  </button>
                </div>
                <pre style={{ background: cardBg, border: `1px solid ${border}`, padding: '20px', fontSize: '13px', fontFamily: "'Courier New', monospace", lineHeight: 1.7, color: text, whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: 0 }}>
                  {summary}
                </pre>
              </div>
            )}
          </div>
        )}

        {matchups.length === 0 && teams.length === 0 && (
          <p style={{ color: muted, fontSize: '14px', marginTop: '40px' }}>No 2026-27 season data yet — check back once the season starts.</p>
        )}
      </div>
    </div>
  )
}
