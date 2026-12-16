'use client'
import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { supabase, LEAGUE_ID, fetchAll } from '../../lib/supabase'
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, Cell
} from 'recharts'
import Nav, { SYNC_EVENT } from '../../components/Nav'
import { DrillProvider, DrillDot } from '../../components/DrillDown'
import { centeredTooltip } from '../../components/ChartTip'
import { useLayout } from '../../hooks/useLayout'
import { buildRatings } from '../../lib/predictions'
import { liveOutcomes } from '../../lib/playoffs'
import { REG_SEASON_WEEKS } from '../../lib/schedule'
import { buildPowerIndex } from '../../lib/powerScore'
import PlayerShare, { playerSeasons } from '../../components/PlayerShare'
import PlayerPaths, { playerPaths, PATH_SORTS } from '../../components/PlayerPaths'
import PlayerFilterBar, { usePlayerFilters, SortSelect, matchesFilters, inYears } from '../../components/PlayerFilters'
import { weeklyRows, WeeklyHeatmap, LuckWeeks, AllPlayRace, Streaks } from '../../components/WeeklyCharts'
import { ComebackOdds, PlayoffPerformance, StandingsRace, StandingsSignal, ChampionDNA } from '../../components/SeasonCharts'
import { loadLineupHistory, normName } from '../../lib/lineupHistory'
import { loadLineupWeekly } from '../../lib/lineupWeekly'
import { BenchPoints, StartSit, ProjectionLuck, Nemesis, PlayoffMoments, BoomBust, MostOutOf, PickupHits, Streaming } from '../../components/LineupWeeklyCharts'
import { teamSources, DraftedVsAdded, RosterBuild } from '../../components/LineupCharts'
import { NflTeamGrid, DraftCrushes, draftManagerMap, CRUSH_SORTS } from '../../components/DraftCharts'
import { GreatestGames, HallOfRecords } from '../../components/RecordBook'
import { buildGameList, scoreGames, recordBook } from '../../lib/records'
import PowerScoreChart, { powerRows, PowerLegend, ManagerArcs, DraftSlotChart, OUTCOMES } from '../../components/PowerScoreCharts'
import { PositionBattles, TradeNetwork, EveryScore, SeasonChaos } from '../../components/InsightCharts'

const MANAGER_COLORS = [
  '#4285F4', '#34A853', '#FBBC04', '#EA4335', '#46BDC6',
  '#7BAAF7', '#a78bfa', '#f97316', '#10b981', '#f43f5e',
  '#a16207', '#64748b',
]

const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST']
const POS_COLORS = {
  QB: '#4285F4', RB: '#34A853', WR: '#FBBC04',
  TE: '#EA4335', K: '#46BDC6', 'D/ST': '#7BAAF7'
}

function ChartCard({ t, title, subtitle, children, filters }) {
  return (
    <div style={{ marginBottom: '60px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <p style={{ fontSize: '10px', letterSpacing: '0.25em', textTransform: 'uppercase', color: t.muted, marginBottom: '4px' }}>{title}</p>
          {subtitle && <p style={{ fontSize: '12px', color: t.muted }}>{subtitle}</p>}
        </div>
        {filters && <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>{filters}</div>}
      </div>
      <div style={{ background: t.chartBg, padding: t.effectiveMobile ? '16px 8px' : '24px', border: `1px solid ${t.border}` }}>
        {children}
      </div>
    </div>
  )
}

const TABS = [
  ['power', 'Power Score'],
  ['games', 'Greatest Games'],
  ['records', 'Record Book'],
  ['managers', 'Managers'],
  ['players', 'Players'],
  ['playoffs', 'Standings & Playoffs'],
  ['draft', 'Draft'],
  ['lineups', 'Lineups'],
  ['league', 'League Trends'],
]

export default function GraphsPage() {
  const { d, effectiveMobile, bg, text, muted, border, cardBg, gold } = useLayout()
  const [mounted, setMounted] = useState(false)

  // Raw data
  const [teams, setTeams] = useState([])
  const [matchups, setMatchups] = useState([])
  const [rosterEntries, setRosterEntries] = useState([])
  const [teamsMap, setTeamsMap] = useState({})
  const [draftPicks, setDraftPicks] = useState([])
  const [allDraftPicks, setAllDraftPicks] = useState([])
  const [playoffMatchups, setPlayoffMatchups] = useState([])
  const [lineup, setLineup] = useState([])
  const [lineupWeekly, setLineupWeekly] = useState(null)

  // Filters
  const [selectedManagers, setSelectedManagers] = useState([])
  // separate manager filter for the three all-time power score charts
  const [powerManagers, setPowerManagers] = useState([])
  const [powerOutcome, setPowerOutcome] = useState('all')
  // team-seasons highlighted (ringed and named) on the power score charts
  const [powerMarks, setPowerMarks] = useState([])
  const [markYear, setMarkYear] = useState(null)
  const [tab, setTabState] = useState('power')
  const playerFilter = usePlayerFilters()
  const [shareSort, setShareSort] = useState('share')
  const [pathSort, setPathSort] = useState('franchise')
  const draftFilter = usePlayerFilters()
  const lineupFilter = usePlayerFilters()
  const [crushSort, setCrushSort] = useState('times')
  const [playerId, setPlayerId] = useState(null)
  const [varianceManager, setVarianceManager] = useState('all')
  const [varianceYearFrom, setVarianceYearFrom] = useState('all')
  const [varianceYearTo, setVarianceYearTo] = useState('all')

  useEffect(() => {
    setMounted(true)
    const fromHash = () => {
      const h = window.location.hash.slice(1)
      if (TABS.some(([k]) => k === h)) setTabState(h)
    }
    fromHash()
    // nav links into a tab (/graphs#records) while already on the page
    window.addEventListener('hashchange', fromHash)
    return () => window.removeEventListener('hashchange', fromHash)
  }, [])
  const setTab = k => {
    setTabState(k)
    window.history.replaceState(null, '', `#${k}`)
  }

  useEffect(() => { loadLineupHistory().then(d => setLineup(d.rows)) }, [])
  useEffect(() => { loadLineupWeekly().then(setLineupWeekly) }, [])

  // Re-fetch when the background ESPN sync (in Nav) lands new data
  const [reloadKey, setReloadKey] = useState(0)
  useEffect(() => {
    const bump = e => { e.preventDefault(); setReloadKey(k => k + 1) }
    window.addEventListener(SYNC_EVENT, bump)
    return () => window.removeEventListener(SYNC_EVENT, bump)
  }, [])

  useEffect(() => {
    const load = async () => {
      const [{ data: teamsData }, { data: matchupsData }, { data: draftPicksData }] = await Promise.all([
        supabase.from('teams').select('*, manager:manager_id(name, slug), season:season_id(year)').eq('league_id', LEAGUE_ID),
        fetchAll(() => supabase.from('matchups').select('*, season:season_id(year), home_team:home_team_id(id, manager_id), away_team:away_team_id(id, manager_id)').eq('league_id', LEAGUE_ID).eq('is_playoff', false)),
        fetchAll(() => supabase.from('draft_picks').select('season, round, pick_in_round, overall_pick, manager_name, player_name, nfl_team, position').eq('league_id', LEAGUE_ID)),
      ])
      const picks = (draftPicksData || []).map(p => ({ ...p, season: parseInt(p.season), round: parseInt(p.round), pick_in_round: parseInt(p.pick_in_round), overall_pick: p.overall_pick != null ? parseInt(p.overall_pick) : null }))
      setAllDraftPicks(picks)
      setDraftPicks(picks.filter(p => p.round === 1))
      supabase.from('matchups').select('id, week, home_score, away_score, is_playoff, is_consolation, is_mol_bowl, season:season_id(year), home_team:home_team_id(id), away_team:away_team_id(id)').eq('league_id', LEAGUE_ID).eq('is_playoff', true).limit(1000)
        .then(({ data }) => setPlayoffMatchups(data || []))

      const teams = teamsData || []
      const matchups = matchupsData || []
      setTeams(teams)
      setMatchups(matchups)

      // Build team id -> {manager, year} map
      const tmap = {}
      teams.forEach(t => { tmap[t.id] = t })
      setTeamsMap(tmap)

      // Set all managers selected by default
      const slugs = [...new Set(teams.map(t => t.manager?.slug).filter(Boolean))]
      if (!reloadKey) {
        setSelectedManagers(slugs)
        setPowerManagers(slugs)
      }

      // Fetch roster entries in batches
      let allEntries = []
      let from = 0
      while (true) {
        const { data: batch } = await supabase
          .from('roster_entries')
          .select('player_id, fpts, avg_pts, team_id, stats, player:player_id(name, position)')
          .eq('league_id', LEAGUE_ID)
          .range(from, from + 999)
        if (!batch || batch.length === 0) break
        allEntries = [...allEntries, ...batch]
        if (batch.length < 1000) break
        from += 1000
      }
      setRosterEntries(allEntries)
    }
    load()
  }, [reloadKey])

  const allManagers = useMemo(() => {
    const seen = new Map()
    teams.forEach(t => {
      if (t.manager?.slug && !seen.has(t.manager.slug)) {
        seen.set(t.manager.slug, t.manager.name)
      }
    })
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [teams])

  const allYears = useMemo(() =>
    [...new Set(teams.map(t => t.season?.year).filter(Boolean))].sort((a, b) => a - b),
    [teams]
  )

  const managerColor = (slug) => {
    const idx = allManagers.findIndex(([s]) => s === slug)
    return MANAGER_COLORS[idx % MANAGER_COLORS.length]
  }

  // ---- CHART 1: League avg PPG by year ----
  const leagueAvgPPG = useMemo(() => {
    const byYear = {}
    matchups.forEach(m => {
      const yr = m.season?.year
      if (!yr) return
      if (!byYear[yr]) byYear[yr] = []
      byYear[yr].push(m.home_score, m.away_score)
    })
    return allYears.map(yr => {
      const scores = byYear[yr] || []
      const avg = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0
      return { year: yr, avg: parseFloat(avg.toFixed(1)) }
    })
  }, [matchups, allYears])

  // ---- CHART 2: Score variance per year (filterable) ----
  const varianceData = useMemo(() => {
    const fromYear = varianceYearFrom !== 'all' ? parseInt(varianceYearFrom) : null
    const toYear = varianceYearTo !== 'all' ? parseInt(varianceYearTo) : null

    const byYearTeam = {}
    matchups.forEach(m => {
      const yr = m.season?.year
      if (!yr) return
      if (fromYear && yr < fromYear) return
      if (toYear && yr > toYear) return

      const addScore = (teamId, score) => {
        const team = teamsMap[teamId]
        if (!team) return
        const slug = team.manager?.slug
        if (varianceManager !== 'all' && slug !== varianceManager) return
        const key = `${yr}-${slug}`
        if (!byYearTeam[key]) byYearTeam[key] = { yr, slug, name: team.manager?.name, scores: [] }
        byYearTeam[key].scores.push(score)
      }
      addScore(m.home_team?.id, m.home_score)
      addScore(m.away_team?.id, m.away_score)
    })

    // Group by year, compute avg std dev
    const byYear = {}
    Object.values(byYearTeam).forEach(({ yr, slug, scores }) => {
      if (!byYear[yr]) byYear[yr] = []
      if (scores.length < 2) return
      const mean = scores.reduce((a, b) => a + b, 0) / scores.length
      const std = Math.sqrt(scores.reduce((s, x) => s + Math.pow(x - mean, 2), 0) / scores.length)
      byYear[yr].push(std)
    })

    return allYears
      .filter(yr => {
        if (fromYear && yr < fromYear) return false
        if (toYear && yr > toYear) return false
        return true
      })
      .map(yr => {
        const stds = byYear[yr] || []
        const avg = stds.length > 0 ? stds.reduce((a, b) => a + b, 0) / stds.length : 0
        return { year: yr, variance: parseFloat(avg.toFixed(2)) }
      })
  }, [matchups, teamsMap, varianceManager, varianceYearFrom, varianceYearTo, allYears])

  // ---- CHART 3: PPG by position per year ----
  const positionPPG = useMemo(() => {
    const byYearPos = {}
    rosterEntries.forEach(e => {
      const team = teamsMap[e.team_id]
      if (!team) return
      const yr = team.season?.year
      const pos = e.player?.position
      if (!yr || !pos || !POSITIONS.includes(pos)) return
      if (!matchesFilters(playerFilter, { manager: team.manager?.slug, year: yr })) return
      // Past seasons store a season average; the current season only has weekly
      // actuals, so average the weeks the player scored (skips byes/inactives).
      let avg = e.avg_pts
      if (avg == null) {
        const wk = Object.values(e.stats?.actual || {}).filter(v => v > 0)
        avg = wk.length ? wk.reduce((a, b) => a + b, 0) / wk.length : null
      }
      if (avg == null) return
      if (!byYearPos[yr]) byYearPos[yr] = {}
      if (!byYearPos[yr][pos]) byYearPos[yr][pos] = []
      byYearPos[yr][pos].push(avg)
    })
    return allYears.filter(yr => byYearPos[yr]).map(yr => {
      const row = { year: yr }
      POSITIONS.forEach(pos => {
        const vals = byYearPos[yr]?.[pos] || []
        row[pos] = vals.length > 0 ? parseFloat((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)) : null
      })
      return row
    })
  }, [rosterEntries, teamsMap, allYears, playerFilter.mgr, playerFilter.from, playerFilter.to])

  // ---- CHARTS 4/5/6: Per-manager trends ----
  const managerPPG = useMemo(() => {
    const byYearSlug = {}
    matchups.forEach(m => {
      const yr = m.season?.year
      if (!yr) return
      const addScore = (teamId, score) => {
        const team = teamsMap[teamId]
        if (!team) return
        const slug = team.manager?.slug
        const key = `${yr}-${slug}`
        if (!byYearSlug[key]) byYearSlug[key] = { yr, slug, name: team.manager?.name, scores: [] }
        byYearSlug[key].scores.push(score)
      }
      addScore(m.home_team?.id, m.home_score)
      addScore(m.away_team?.id, m.away_score)
    })
    const byYear = {}
    Object.values(byYearSlug).forEach(({ yr, slug, name, scores }) => {
      if (!byYear[yr]) byYear[yr] = { year: yr }
      const avg = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0
      byYear[yr][slug] = parseFloat(avg.toFixed(1))
    })
    return allYears.map(yr => byYear[yr] || { year: yr })
  }, [matchups, teamsMap, allYears])

  const managerPowerScore = useMemo(() => {
    // Power score per team per year, on the league's all-time scale (lib/powerScore.js)
    const { byTeam } = buildPowerIndex(matchups, teams)
    const result = {}
    teams.forEach(t => {
      const yr = t.season?.year
      const slug = t.manager?.slug
      if (!yr || !slug || byTeam[t.id] == null) return
      ;(result[yr] ||= { year: yr })[slug] = parseFloat(byTeam[t.id].toFixed(1))
    })
    return allYears.map(yr => result[yr] || { year: yr })
  }, [teams, matchups, allYears])

  // Every team-season on the all-time scale, for the three all-time charts
  const powerTest = OUTCOMES.find(([k]) => k === powerOutcome)?.[2] || null
  // where the season in progress stands, so the outcome filter can include it
  const liveOutcome = useMemo(() => {
    if (!teams.length || !matchups.length) return {}
    const year = Math.max(...teams.map(t => t.season?.year || 0))
    const cur = teams.filter(t => t.season?.year === year && t.final_standing == null)
    if (!cur.length) return {}
    const reg = matchups.filter(m => m.season?.year === year)
    const { rows } = buildRatings({ teams: cur, matchups: reg, throughWeek: REG_SEASON_WEEKS })
    return liveOutcomes({
      teams: cur, regMatchups: reg, year, regWeeks: REG_SEASON_WEEKS, ratingsRows: rows,
      poGames: playoffMatchups.filter(m => m.season?.year === year),
    })
  }, [teams, matchups, playoffMatchups])
  const allTimePower = useMemo(() => (teams.length && matchups.length ? powerRows(teams, matchups, liveOutcome, playoffMatchups) : []), [teams, matchups, liveOutcome, playoffMatchups])
  const currentYear = allYears.length ? Math.max(...allYears) : ''
  const mgrOf = useMemo(() => draftManagerMap(allManagers), [allManagers])
  const draftYears = useMemo(() => [...new Set(allDraftPicks.map(p => p.season))].sort((a, b) => a - b), [allDraftPicks])
  const sources = useMemo(() => (lineup.length && allTimePower.length && allDraftPicks.length ? teamSources(lineup, allTimePower, allDraftPicks, mgrOf) : []), [lineup, allTimePower, allDraftPicks, mgrOf])
  const weekly = useMemo(() => (teams.length && matchups.length ? weeklyRows(matchups, teams) : []), [teams, matchups])
  // Greatest Games and the Record Book: every game, lineups 2019 on, database before
  const gameList = useMemo(() => (teams.length && matchups.length && lineupWeekly
    ? buildGameList({ lw: lineupWeekly, teams, matchups: [...matchups, ...playoffMatchups] }) : []), [teams, matchups, playoffMatchups, lineupWeekly])
  const greatest = useMemo(() => (gameList.length ? scoreGames(gameList) : []), [gameList])
  const records = useMemo(() => (gameList.length ? recordBook({ games: gameList, power: allTimePower }) : []), [gameList, allTimePower])

  // Weekly-lineup charts: managers there are site names; filters use slugs
  const slugOfName = useMemo(() => Object.fromEntries(allManagers.map(([s, n]) => [n, s])), [allManagers])
  const colorByName = n => managerColor(slugOfName[n])
  const keepFor = f => g => inYears(f, g.year) && (f.mgr === 'all' || slugOfName[g.mgr] === f.mgr)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const keepLineup = useCallback(keepFor(lineupFilter), [lineupFilter.mgr, lineupFilter.from, lineupFilter.to, slugOfName])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const keepPlayer = useCallback(keepFor(playerFilter), [playerFilter.mgr, playerFilter.from, playerFilter.to, slugOfName])
  const keepPlayerYears = useCallback(g => inYears(playerFilter, g.year), [playerFilter.from, playerFilter.to])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const keepDraft = useCallback(keepFor(draftFilter), [draftFilter.mgr, draftFilter.from, draftFilter.to, slugOfName])
  const draftedBy = useMemo(() => {
    const set = new Set()
    allDraftPicks.forEach(p => { const m = mgrOf(p.manager_name); if (m) set.add(`${p.season}|${m.name}|${normName(p.player_name)}`) })
    return (year, mgr, name) => set.has(`${year}|${mgr}|${normName(name)}`)
  }, [allDraftPicks, mgrOf])
  const nameOfSlug = f => (f.mgr === 'all' ? null : allManagers.find(([s]) => s === f.mgr)?.[1] || null)
  const lineupYears = lineupWeekly?.seasons || []
  const lineupManagers = useMemo(() => (lineupWeekly ? allManagers.filter(([, n]) => lineupWeekly.games.some(g => g.mgr === n)) : []), [lineupWeekly, allManagers])
  const loadingLineups = <p style={{ fontSize: '12px', color: muted }}>Loading lineups…</p>
  const paths = useMemo(() => (rosterEntries.length ? playerPaths(rosterEntries, teams) : []), [rosterEntries, teams])
  const playerShareRows = useMemo(
    () => (allTimePower.length && rosterEntries.length ? playerSeasons(rosterEntries, allTimePower, matchups, currentYear, lineup) : []),
    [allTimePower, rosterEntries, matchups, currentYear, lineup]
  )

  const managerLuck = useMemo(() => {
    const matchupsByYear = {}
    matchups.forEach(m => {
      const yr = m.season?.year
      if (!yr) return
      if (!matchupsByYear[yr]) matchupsByYear[yr] = []
      matchupsByYear[yr].push(m)
    })
    const byYear = {}
    teams.forEach(t => {
      const yr = t.season?.year
      const slug = t.manager?.slug
      if (!yr || !slug) return
      const seasonMatchups = matchupsByYear[yr] || []
      const weeks = [...new Set(seasonMatchups.map(m => m.week))].sort((a, b) => a - b)
      const myScores = []
      seasonMatchups.forEach(m => {
        if (m.home_team?.manager_id === t.manager_id) myScores.push({ week: m.week, score: m.home_score })
        else if (m.away_team?.manager_id === t.manager_id) myScores.push({ week: m.week, score: m.away_score })
      })
      if (myScores.length === 0) return
      let allPlayTotal = 0
      weeks.forEach(week => {
        const weekGames = seasonMatchups.filter(m => m.week === week)
        const allScores = []
        weekGames.forEach(m => {
          allScores.push({ managerId: m.home_team?.manager_id, score: m.home_score })
          allScores.push({ managerId: m.away_team?.manager_id, score: m.away_score })
        })
        const myWeekScore = myScores.find(s => s.week === week)?.score
        if (myWeekScore === undefined || allScores.length < 2) return
        const wins = allScores.filter(o => o.managerId !== t.manager_id && myWeekScore > o.score).length
        allPlayTotal += wins / (allScores.length - 1)
      })
      const luck = parseFloat((t.wins - allPlayTotal).toFixed(2))
      if (!byYear[yr]) byYear[yr] = { year: yr }
      byYear[yr][slug] = luck
    })
    return allYears.map(yr => byYear[yr] || { year: yr })
  }, [teams, matchups, allYears])

  // Chart 7: Draft slot → avg final standing
  const slotStandingData = useMemo(() => {
    if (!draftPicks.length || !matchups.length) return []
    const winMap = {}
    matchups.forEach(m => {
      const yr = m.season?.year
      if (!yr) return
      const add = (teamId, won) => {
        const mgr = teamsMap[teamId]?.manager?.name
        if (!mgr) return
        const k = `${yr}|||${mgr}`
        if (!winMap[k]) winMap[k] = 0
        if (won) winMap[k]++
      }
      add(m.home_team?.id, m.home_score > m.away_score)
      add(m.away_team?.id, m.away_score > m.home_score)
    })
    const standingMap = {}
    const seasons = [...new Set(Object.keys(winMap).map(k => k.split('|||')[0]))]
    seasons.forEach(yr => {
      const entries = Object.entries(winMap).filter(([k]) => k.startsWith(`${yr}|||`)).sort((a, b) => b[1] - a[1])
      entries.forEach(([k], i) => { standingMap[k] = i + 1 })
    })
    const slotAccum = {}
    draftPicks.forEach(p => {
      const slot = p.pick_in_round
      const standing = standingMap[`${p.season}|||${p.manager_name}`]
      if (!slot || !standing) return
      if (!slotAccum[slot]) slotAccum[slot] = []
      slotAccum[slot].push(standing)
    })
    return Object.entries(slotAccum).sort((a, b) => Number(a[0]) - Number(b[0])).map(([slot, arr]) => ({
      slot: `#${slot}`,
      avgPlace: parseFloat((arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(2)),
      n: arr.length,
    }))
  }, [draftPicks, matchups, teamsMap])

  const drillRef = useRef({ open: () => {} })
  const drillData = useMemo(() => ({
    teams, matchups, playoffMatchups, weekly, power: allTimePower, picks: allDraftPicks, mgrOf, lineup, lw: lineupWeekly, rosterEntries, colorOf: managerColor,
  }), [teams, matchups, playoffMatchups, weekly, allTimePower, allDraftPicks, mgrOf, lineup, lineupWeekly, rosterEntries])

  if (!mounted || teams.length === 0) return (
    <div style={{ background: bg, minHeight: '100vh', color: text, fontFamily: "'Inter', sans-serif" }}>
      <Nav />
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: effectiveMobile ? '90px 16px' : '120px 24px' }}>
        <p style={{ color: muted }}>Loading charts...</p>
      </div>
    </div>
  )

  const chartBg = d ? 'var(--fc-card)' : 'var(--fc-card)'
  const gridColor = d ? 'rgba(255,255,255,0.06)' : 'rgba(13,33,82,0.08)'
  const tooltipStyle = {
    background: d ? '#2b3242' : '#fff',
    border: `1px solid ${border}`,
    borderRadius: 0,
    fontSize: '12px',
    color: text,
  }

  const cardTheme = { muted, chartBg, effectiveMobile, border }
  const drillTheme = { d, text, muted, border, bg, effectiveMobile }

  const selectStyle = {
    background: cardBg, border: `1px solid ${border}`, color: text,
    padding: '5px 10px', fontSize: '11px', fontFamily: "'Inter', sans-serif",
    outline: 'none', cursor: 'pointer',
  }

  const ManagerToggle = ({ selected = selectedManagers, setSelected = setSelectedManagers }) => (
    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '16px' }}>
      <button
        onClick={() => setSelected(allManagers.map(([s]) => s))}
        style={{ ...selectStyle, padding: '4px 10px', fontSize: '10px', letterSpacing: '0.1em', textTransform: 'uppercase' }}
      >All</button>
      <button
        onClick={() => setSelected([])}
        style={{ ...selectStyle, padding: '4px 10px', fontSize: '10px', letterSpacing: '0.1em', textTransform: 'uppercase' }}
      >None</button>
      {allManagers.map(([slug, name]) => {
        const active = selected.includes(slug)
        return (
          <button
            key={slug}
            onClick={() => setSelected(prev =>
              prev.includes(slug) ? prev.filter(s => s !== slug) : [...prev, slug]
            )}
            style={{
              padding: '4px 10px', fontSize: '11px', cursor: 'pointer',
              fontFamily: "'Inter', sans-serif",
              background: active ? managerColor(slug) : 'none',
              border: `1px solid ${active ? managerColor(slug) : border}`,
              color: active ? '#fff' : muted,
            }}
          >
            {name}
          </button>
        )
      })}
    </div>
  )

  const chartHeight = effectiveMobile ? 260 : 340

  return (
    <DrillProvider data={drillData} theme={drillTheme} apiRef={drillRef}>
    <div style={{ background: bg, minHeight: '100vh', color: text, fontFamily: "'Inter', sans-serif" }}>
      <Nav />
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: effectiveMobile ? '90px 16px 60px' : '120px 24px 80px' }}>

        <div style={{ marginBottom: '48px' }}>
          <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? '36px' : 'clamp(40px, 6vw, 72px)', fontWeight: '400', letterSpacing: '-0.02em', marginBottom: '8px' }}>
            Graphs
          </h1>
          <p style={{ color: muted, fontSize: '13px' }}>League trends across {allYears.length} seasons · click any bar, dot, cell or row for the full breakdown</p>
        </div>

        <div style={{ display: 'flex', gap: effectiveMobile ? '2px' : '8px', flexWrap: 'wrap', borderBottom: `1px solid ${border}`, marginBottom: '36px' }}>
          {TABS.map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} style={{
              background: 'none', border: 'none', cursor: 'pointer', fontFamily: "'Inter', sans-serif",
              padding: effectiveMobile ? '8px 7px' : '10px 14px', fontSize: effectiveMobile ? '10px' : '12px',
              letterSpacing: '0.12em', textTransform: 'uppercase',
              color: tab === k ? text : muted,
              borderBottom: `2px solid ${tab === k ? gold : 'transparent'}`, marginBottom: '-1px',
            }}>{label}</button>
          ))}
        </div>

        {tab === 'power' && <>
        {/* All-time power score: three views of every team-season */}
        <div style={{ marginBottom: '20px' }}>
          <p style={{ fontSize: '10px', letterSpacing: '0.25em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>
            Managers · power score charts below
          </p>
          <ManagerToggle selected={powerManagers} setSelected={setPowerManagers} />
          <p style={{ fontSize: '11px', color: muted, marginTop: '-8px' }}>
            {powerManagers.length === allManagers.length
              ? 'Showing every manager.'
              : `Showing ${powerManagers.length} of ${allManagers.length} managers in their own colors. Everyone else stays as faded gray dots, so all-time ranks keep their context.`}
          </p>
          <p style={{ fontSize: '10px', letterSpacing: '0.25em', textTransform: 'uppercase', color: muted, margin: '16px 0 8px' }}>
            Season outcome
          </p>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
            {OUTCOMES.map(([key, label]) => {
              const active = powerOutcome === key
              return (
                <button key={key} onClick={() => setPowerOutcome(key)} style={{
                  padding: '4px 10px', fontSize: '11px', cursor: 'pointer', fontFamily: "'Inter', sans-serif",
                  background: active ? text : 'none', border: `1px solid ${active ? text : border}`, color: active ? bg : muted,
                }}>{label}</button>
              )
            })}
          </div>
          {powerOutcome !== 'all' && powerTest && (
            <p style={{ fontSize: '11px', color: muted }}>
              {allTimePower.filter(r => powerTest(r) && powerManagers.includes(r.slug)).length} team-seasons match; the rest fade out. {currentYear} teams count once that outcome is settled.
            </p>
          )}
          {(() => {
            const yrs = [...new Set(allTimePower.map(r => r.year))].sort((a, b) => b - a)
            const yr = markYear ?? yrs[0]
            const byId = Object.fromEntries(allTimePower.map(r => [r.id, r]))
            const toggle = id => setPowerMarks(m => (m.includes(id) ? m.filter(x => x !== id) : [...m, id]))
            const chip = (on, extra) => ({
              padding: '4px 10px', fontSize: '11px', cursor: 'pointer', fontFamily: "'Inter', sans-serif",
              background: on ? (d ? '#38bdf8' : '#0284c7') : 'none', border: `1px solid ${on ? (d ? '#38bdf8' : '#0284c7') : border}`,
              color: on ? (d ? '#0b1220' : '#fff') : muted, ...extra,
            })
            return <>
              <p style={{ fontSize: '10px', letterSpacing: '0.25em', textTransform: 'uppercase', color: muted, margin: '16px 0 8px' }}>
                Highlight teams
              </p>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '8px' }}>
                <select value={yr ?? ''} onChange={e => setMarkYear(Number(e.target.value))} style={{
                  padding: '4px 8px', fontSize: '11px', fontFamily: "'Inter', sans-serif", background: 'none', color: text, border: `1px solid ${border}`,
                }}>
                  {yrs.map(y => <option key={y} value={y} style={{ color: '#000' }}>{y}</option>)}
                </select>
                {allTimePower.filter(r => r.year === yr).sort((a, b) => a.name.localeCompare(b.name)).map(r => (
                  <button key={r.id} onClick={() => toggle(r.id)} style={chip(powerMarks.includes(r.id))}>{r.name}</button>
                ))}
              </div>
              {powerMarks.length > 0 && (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '11px', color: muted }}>Highlighted:</span>
                  {powerMarks.filter(id => byId[id]).map(id => (
                    <button key={id} onClick={() => toggle(id)} title="Remove" style={chip(true)}>{byId[id].year} {byId[id].name} ×</button>
                  ))}
                  <button onClick={() => setPowerMarks([])} style={chip(false, { border: 'none', textDecoration: 'underline' })}>Clear</button>
                </div>
              )}
              <p style={{ fontSize: '11px', color: muted }}>Pick a season, then any of its teams. Picked teams are ringed in blue and named on every chart below, whatever the filters.</p>
            </>
          })()}
        </div>
        {[
          ['season', 'All-Time Power Score · Season by Season', 'Every team-season on one all-time scale (50 = average team-season, 15 points = one standard deviation). One row per season. Hover a dot for its inputs.'],
          ['swarm', 'All-Time Power Score · Every Team', `Every team-season ranked on one line; ${currentYear} teams are ringed in dark. Hover a dot for its inputs.`],
          ['drivers', 'What Drives Power Score', 'PPG vs. league average against all-play win %. Hover a dot for its score and inputs.'],
        ].map(([variant, title, subtitle]) => (
          <ChartCard t={cardTheme} key={variant} title={title} subtitle={subtitle}>
            <PowerLegend d={d} muted={muted} text={text} current={currentYear} marked={powerMarks.length} managers={powerManagers.length < allManagers.length ? allManagers.filter(([s]) => powerManagers.includes(s)).map(([s, n]) => [n, managerColor(s)]) : null} />
            <PowerScoreChart variant={variant} rows={allTimePower} selected={powerManagers} outcome={powerTest} marked={powerMarks} colorOf={managerColor} d={d} effectiveMobile={effectiveMobile} text={text} muted={muted} gridColor={d ? 'rgba(255,255,255,0.08)' : 'rgba(13,33,82,0.1)'} surface={chartBg} />
          </ChartCard>
        ))}

        {/* Career arcs: one small chart per manager */}
        <ChartCard t={cardTheme} title="Manager Career Arcs" subtitle="Each manager's power score by season, best career average first. Gray lines are everyone else; dashed line is the all-time average (50). Gold ring = champion. Hover a dot for its inputs.">
          <ManagerArcs rows={allTimePower} managers={allManagers.filter(([s]) => powerManagers.includes(s))} outcome={powerTest} marked={powerMarks} colorOf={managerColor} d={d} effectiveMobile={effectiveMobile} text={text} muted={muted} gridColor={d ? 'rgba(255,255,255,0.08)' : 'rgba(13,33,82,0.1)'} surface={chartBg} />
        </ChartCard>

        </>}

        {tab === 'games' && (
          <ChartCard t={cardTheme} title="Greatest Games" subtitle="Every game in league history, scored on how much both teams put up, how close it was, how many starters went off, and how much it mattered to how the season ended.">
            <GreatestGames games={greatest} managers={allManagers} d={d} text={text} muted={muted} border={border} bg={bg} cardBg={cardBg} gold={gold} effectiveMobile={effectiveMobile} />
          </ChartCard>
        )}

        {tab === 'records' && (
          <HallOfRecords sections={records} text={text} muted={muted} border={border} cardBg={cardBg} gold={gold} effectiveMobile={effectiveMobile} />
        )}

        {tab === 'managers' && <>
        {/* Charts 4/5/6: Manager trends -- shared toggle */}
        <div style={{ marginBottom: '24px' }}>
          <p style={{ fontSize: '10px', letterSpacing: '0.25em', textTransform: 'uppercase', color: muted, marginBottom: '12px' }}>Manager Filter</p>
          <ManagerToggle />
        </div>

        {/* Chart 4: Manager PPG */}
        <ChartCard t={cardTheme} title="PPG by Manager Over Time" subtitle="Average weekly score per season per manager">
          <ResponsiveContainer width="100%" height={chartHeight}>
            <LineChart data={managerPPG} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="year" tick={{ fill: muted, fontSize: 11 }} axisLine={{ stroke: border }} tickLine={false} />
              <YAxis tick={{ fill: muted, fontSize: 11 }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
              <Tooltip wrapperStyle={centeredTooltip} contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: '11px', color: muted }} />
              {allManagers.filter(([slug]) => selectedManagers.includes(slug)).map(([slug, name]) => (
                <Line key={slug} type="monotone" dataKey={slug} stroke={managerColor(slug)} strokeWidth={2} dot={<DrillDot r={3} to={p => ({ type: 'team', mgr: slug, year: Number(p.year) })} />} activeDot={<DrillDot r={5} active to={p => ({ type: 'team', mgr: slug, year: Number(p.year) })} />} name={name} connectNulls />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Chart 5: Power Score */}
        <ChartCard t={cardTheme} title="Power Score by Manager Over Time" subtitle="Season dominance vs. that year's league, on one all-time scale (50 = average team-season)">
          <ResponsiveContainer width="100%" height={chartHeight}>
            <LineChart data={managerPowerScore} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="year" tick={{ fill: muted, fontSize: 11 }} axisLine={{ stroke: border }} tickLine={false} />
              <YAxis tick={{ fill: muted, fontSize: 11 }} axisLine={false} tickLine={false} domain={[dataMin => Math.min(0, Math.floor(dataMin / 10) * 10), dataMax => Math.max(100, Math.ceil(dataMax / 10) * 10)]} />
              <Tooltip wrapperStyle={centeredTooltip} contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: '11px', color: muted }} />
              {allManagers.filter(([slug]) => selectedManagers.includes(slug)).map(([slug, name]) => (
                <Line key={slug} type="monotone" dataKey={slug} stroke={managerColor(slug)} strokeWidth={2} dot={<DrillDot r={3} to={p => ({ type: 'team', mgr: slug, year: Number(p.year) })} />} activeDot={<DrillDot r={5} active to={p => ({ type: 'team', mgr: slug, year: Number(p.year) })} />} name={name} connectNulls />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Chart 6: Luck */}
        <ChartCard t={cardTheme} title="Luck by Manager Over Time" subtitle="Wins above or below expectation based on all-play win rate">
          <ResponsiveContainer width="100%" height={chartHeight}>
            <LineChart data={managerLuck} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="year" tick={{ fill: muted, fontSize: 11 }} axisLine={{ stroke: border }} tickLine={false} />
              <YAxis tick={{ fill: muted, fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip wrapperStyle={centeredTooltip} contentStyle={tooltipStyle} formatter={(val) => [val > 0 ? `+${val}` : val, 'Luck']} />
              <Legend wrapperStyle={{ fontSize: '11px', color: muted }} />
              {allManagers.filter(([slug]) => selectedManagers.includes(slug)).map(([slug, name]) => (
                <Line key={slug} type="monotone" dataKey={slug} stroke={managerColor(slug)} strokeWidth={2} dot={<DrillDot r={3} to={p => ({ type: 'team', mgr: slug, year: Number(p.year) })} />} activeDot={<DrillDot r={5} active to={p => ({ type: 'team', mgr: slug, year: Number(p.year) })} />} name={name} connectNulls />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Weekly heatmap */}
        <ChartCard t={cardTheme} title="Weekly Heatmap" subtitle="Every regular-season week of each manager's career, colored by score vs. that week's league average. Gold bar = title season; right column = career average. Hover a cell for the game.">
          <WeeklyHeatmap weeks={weekly} managers={allManagers.filter(([s]) => selectedManagers.includes(s))} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
        </ChartCard>

        <ChartCard t={cardTheme} title="Every Score" subtitle="Every regular-season score each manager has posted, one dot per game. Shows the shape behind the averages: tight, streaky, or long boom tails. Hover a dot; click it for the game.">
          <EveryScore weeks={weekly} managers={allManagers.filter(([s]) => selectedManagers.includes(s))} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
        </ChartCard>

        {/* Bad-luck weeks */}
        <ChartCard t={cardTheme} title="Bad-Luck Weeks" subtitle="Unlucky loss = a top-3 score that week that still lost. Lucky win = a bottom-3 score that still won. Sorted by net luck; hover a bar for the games.">
          <LuckWeeks weeks={weekly} managers={allManagers.filter(([s]) => selectedManagers.includes(s))} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
        </ChartCard>

        {/* Streaks */}
        <ChartCard t={cardTheme} title="Streaks" subtitle="The longest runs in league history, carried across seasons. Pick a streak type; hover a row for the games.">
          <Streaks weeks={weekly} managers={allManagers.filter(([s]) => selectedManagers.includes(s))} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
        </ChartCard>

        <ChartCard t={cardTheme} title="Trade Network" subtitle="Who trades with whom, and who came out ahead. Hover a manager to isolate their deals, hover a line for the trades.">
          {lineupWeekly && allDraftPicks.length ? <TradeNetwork data={lineupWeekly} drafted={draftedBy} colorOf={colorByName} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} /> : loadingLineups}
        </ChartCard>

        </>}

        {tab === 'players' && <>
        <div style={{ marginBottom: '28px', padding: '14px 16px', border: `1px solid ${border}`, background: cardBg }}>
          <PlayerFilterBar f={playerFilter} managers={allManagers} years={allYears} text={text} muted={muted} border={border} cardBg={cardBg} effectiveMobile={effectiveMobile} label="Filter player charts" />
          <p style={{ fontSize: '11px', color: muted, marginTop: '8px' }}>Applies to every chart on this tab. The position and roster-build charts are team-level, so they use only the manager and year filters.</p>
        </div>

        {/* Player share of team scoring */}
        <ChartCard t={cardTheme} title="Player Share of Team Scoring" subtitle="How much of a team's scoring a player carried that season, whose team it was, and how that team finished. Tap a row for every season of that player."
          filters={<SortSelect value={shareSort} onChange={setShareSort} options={[['share', 'Share, high to low'], ['share-asc', 'Share, low to high'], ['year', 'Newest season'], ['power', 'Team power score'], ['name', 'Player name']]} text={text} border={border} cardBg={cardBg} />}>
          {playerShareRows.length
            ? <PlayerShare seasons={playerShareRows} teams={teams} f={playerFilter} sort={shareSort} playerId={playerId} setPlayerId={setPlayerId} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
            : <p style={{ fontSize: '12px', color: muted }}>Loading rosters…</p>}
        </ChartCard>

        {/* Player paths: franchise players and journeymen */}
        <ChartCard t={cardTheme} title="Franchise Players & Journeymen" subtitle="Each row is a player's path through the league, one dot per season in the color of the manager who had them. Sort by longest stay with one manager or by most managers."
          filters={<SortSelect value={pathSort} onChange={setPathSort} options={PATH_SORTS} text={text} border={border} cardBg={cardBg} />}>
          {paths.length
            ? <PlayerPaths paths={paths} years={allYears} f={playerFilter} sort={pathSort} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
            : <p style={{ fontSize: '12px', color: muted }}>Loading rosters…</p>}
        </ChartCard>

        <ChartCard t={cardTheme} title="Roster Build by Position" subtitle="Which positions each team's started points came from, and whether out-scoring the league at a position goes with a better power score. Hover a dot or bar segment.">
          {sources.length
            ? <RosterBuild sources={sources} f={playerFilter} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
            : <p style={{ fontSize: '12px', color: muted }}>Loading lineups…</p>}
        </ChartCard>

        <ChartCard t={cardTheme} title="Boom or Bust" subtitle="Each player's points per start against how much they swung week to week. Pick a position; hover a dot for his range.">
          {lineupWeekly ? <BoomBust data={lineupWeekly} keep={keepPlayer} f={playerFilter} colorOf={colorByName} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} /> : loadingLineups}
        </ChartCard>

        <ChartCard t={cardTheme} title="Who Got the Most Out of Him" subtitle="Players started by more than one manager: points per start with each. Hover a dot.">
          {lineupWeekly ? <MostOutOf data={lineupWeekly} keep={keepPlayerYears} f={playerFilter} mgrFilter={nameOfSlug(playerFilter)} colorOf={colorByName} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} /> : loadingLineups}
        </ChartCard>

        <ChartCard t={cardTheme} title="Nemesis Players" subtitle="The opposing players who have done the most damage against one manager. Uses the manager filter above, or pick one here. Hover a bar.">
          {lineupWeekly ? <Nemesis data={lineupWeekly} keep={keepPlayerYears} victim={nameOfSlug(playerFilter)} managers={lineupManagers.map(([, n]) => n)} f={playerFilter} colorOf={colorByName} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} /> : loadingLineups}
        </ChartCard>

        {/* Chart 3: Position PPG */}
        <ChartCard t={cardTheme} title="Average PPG by Position" subtitle="How scoring has shifted across positions over the years">
          <ResponsiveContainer width="100%" height={chartHeight}>
            <LineChart data={positionPPG} margin={{ top: 8, right: 16, left: 0, bottom: 0 }} style={{ cursor: 'pointer' }} onClick={st => st?.activeLabel != null && drillRef.current.open({ type: 'season', year: Number(st.activeLabel) })}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="year" tick={{ fill: muted, fontSize: 11 }} axisLine={{ stroke: border }} tickLine={false} />
              <YAxis tick={{ fill: muted, fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip wrapperStyle={centeredTooltip} contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: '11px', color: muted }} />
              {POSITIONS.map(pos => (
                <Line key={pos} type="monotone" dataKey={pos} stroke={POS_COLORS[pos]} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        </>}

        {tab === 'playoffs' && <>
        <ChartCard t={cardTheme} title="Comeback Odds" subtitle="For any record after any week: how often teams in that spot made the playoffs or won it all. This season's teams are the colored dots.">
          <ComebackOdds weeks={weekly} teams={teams} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
        </ChartCard>

        <ChartCard t={cardTheme} title="Standings Race" subtitle="Where every team sat in the standings after each week of a season.">
          <StandingsRace weeks={weekly} teams={teams} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
        </ChartCard>

        <ChartCard t={cardTheme} title="Season Chaos Index" subtitle="Every regular season ranked from most chaotic to most predictable. Hover a season for what drove its score; click it for the full season.">
          <SeasonChaos weeks={weekly} teams={teams} currentYear={currentYear} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
        </ChartCard>

        <ChartCard t={cardTheme} title="When the Standings Stop Lying" subtitle="How much a team's first N weeks tell you about how it plays the rest of the way. Click a week on the left to see every team at that point.">
          <StandingsSignal weeks={weekly} teams={teams} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
        </ChartCard>

        <ChartCard t={cardTheme} title="Playoff Performance" subtitle="Who raises their game in the playoffs, how each seed has done, and the biggest upsets.">
          {playoffMatchups.length
            ? <PlayoffPerformance playoffMatchups={playoffMatchups} weeks={weekly} teams={teams} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
            : <p style={{ fontSize: '12px', color: muted }}>Loading playoff games…</p>}
        </ChartCard>

        <ChartCard t={cardTheme} title="Championship DNA" subtitle="Every champion against the rest of the field on five measures, with this season's teams overlaid. Hover any dot.">
          <ChampionDNA rows={allTimePower} teams={teams} weeks={weekly} draftPicks={draftPicks} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
        </ChartCard>

        <ChartCard t={cardTheme} title="Playoff Heroes & the Bench That Cost Them" subtitle="The biggest single-player games in the winners bracket since 2019, and playoff losses one lineup swap would have won.">
          {lineupWeekly ? <PlayoffMoments data={lineupWeekly} colorOf={colorByName} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} /> : loadingLineups}
        </ChartCard>
        </>}

        {tab === 'draft' && <>
        {/* All-time power score: three views of every team-season */}
        <div style={{ marginBottom: '20px' }}>
          <p style={{ fontSize: '10px', letterSpacing: '0.25em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>
            Managers · draft vs. power score chart below
          </p>
          <ManagerToggle selected={powerManagers} setSelected={setPowerManagers} />
          <p style={{ fontSize: '11px', color: muted, marginTop: '-8px' }}>
            {powerManagers.length === allManagers.length
              ? 'Showing every manager.'
              : `Showing ${powerManagers.length} of ${allManagers.length} managers in their own colors. Everyone else stays as faded gray dots, so all-time ranks keep their context.`}
          </p>
        </div>
        {/* Does an early pick help? */}
        <ChartCard t={cardTheme} title="Draft Slot vs. Power Score" subtitle="Each manager's first-round slot against that season's power score. Short bars are the average for each slot; the dashed line is the overall trend. Hover a dot for its inputs.">
          <PowerLegend d={d} muted={muted} text={text} current={null} managers={powerManagers.length < allManagers.length ? allManagers.filter(([s]) => powerManagers.includes(s)).map(([s, n]) => [n, managerColor(s)]) : null} />
          <DraftSlotChart rows={allTimePower} picks={draftPicks} selected={powerManagers} colorOf={managerColor} d={d} effectiveMobile={effectiveMobile} text={text} muted={muted} gridColor={d ? 'rgba(255,255,255,0.08)' : 'rgba(13,33,82,0.1)'} surface={chartBg} />
          <p style={{ fontSize: '11px', color: muted, marginTop: '10px' }}>About 9 seasons per slot, so a slot's average can swing a lot on one or two seasons. Read the overall trend more than any single slot.</p>
        </ChartCard>

        {/* Chart 7: Draft slot vs final standing */}
        {slotStandingData.length > 0 && (
          <ChartCard t={cardTheme} title="Draft Slot → Final Standing" subtitle="Avg final place per pick slot across all seasons · lower = finished higher (1st = best)">
            <ResponsiveContainer width="100%" height={chartHeight}>
              <BarChart data={slotStandingData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="slot" tick={{ fill: muted, fontSize: 11 }} axisLine={{ stroke: border }} tickLine={false} />
                <YAxis tick={{ fill: muted, fontSize: 11 }} axisLine={false} tickLine={false} domain={[1, 'dataMax']} label={{ value: 'Avg place', angle: -90, position: 'insideLeft', fill: muted, fontSize: 10 }} />
                <Tooltip wrapperStyle={centeredTooltip} contentStyle={tooltipStyle} formatter={(val, name, props) => [`${val} (${props.payload.n} seasons)`, 'Avg final place']} />
                <Bar dataKey="avgPlace" name="Avg final place" radius={[2, 2, 0, 0]} style={{ cursor: 'pointer' }} onClick={e => e?.slot && drillRef.current.open({ type: 'slot', slot: Number(String(e.slot).replace('#', '')) })}>
                  {slotStandingData.map((entry, i) => {
                    const median = slotStandingData.reduce((s, d) => s + d.avgPlace, 0) / slotStandingData.length
                    return <Cell key={i} fill={entry.avgPlace < median ? '#34A853' : '#EA4335'} />
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        )}


        <div style={{ margin: '12px 0 28px', padding: '14px 16px', border: `1px solid ${border}`, background: cardBg }}>
          <PlayerFilterBar f={draftFilter} managers={allManagers} years={draftYears} text={text} muted={muted} border={border} cardBg={cardBg} effectiveMobile={effectiveMobile} label="Filter draft charts below" />
          <p style={{ fontSize: '11px', color: muted, marginTop: '8px' }}>Applies to the NFL team grid, Draft Crushes, and Drafted vs. Picked Up (manager and year).</p>
        </div>

        <ChartCard t={cardTheme} title="Manager × NFL Team" subtitle="Which NFL teams each manager drafts from, across every round of every draft. Hover a cell for the players.">
          <NflTeamGrid picks={allDraftPicks} f={draftFilter} mgrOf={mgrOf} managers={allManagers} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
        </ChartCard>

        <ChartCard t={cardTheme} title="Draft Crushes" subtitle="Players the same manager drafted in more than one season."
          filters={<SortSelect value={crushSort} onChange={setCrushSort} options={CRUSH_SORTS} text={text} border={border} cardBg={cardBg} />}>
          <DraftCrushes picks={allDraftPicks} f={draftFilter} sort={crushSort} mgrOf={mgrOf} years={draftYears} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
        </ChartCard>

        <ChartCard t={cardTheme} title="Drafted vs. Picked Up" subtitle="How much of each team's started points came from the manager's own draft picks vs. players added during the season, against power score. Hover a dot for the key players.">
          {sources.length
            ? <DraftedVsAdded sources={sources} f={draftFilter} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
            : <p style={{ fontSize: '12px', color: muted }}>Loading lineups…</p>}
        </ChartCard>

        <ChartCard t={cardTheme} title="Waiver & Trade Hits" subtitle="The best in-season pickups by points started afterward, and how much each manager gets from adds. Hover a bar.">
          {lineupWeekly && allDraftPicks.length ? <PickupHits data={lineupWeekly} keep={keepDraft} drafted={draftedBy} f={draftFilter} colorOf={colorByName} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} /> : loadingLineups}
        </ChartCard>
        </>}

        {tab === 'lineups' && <>
        <div style={{ marginBottom: '28px' }}>
          <PlayerFilterBar f={lineupFilter} managers={lineupManagers} years={lineupYears} showPlayer={false} text={text} muted={muted} border={border} cardBg={cardBg} effectiveMobile={effectiveMobile} label="Filter lineup charts" />
          <p style={{ fontSize: '11px', color: muted, marginTop: '8px' }}>Built from ESPN&apos;s week-by-week lineups, 2019 on (ESPN keeps none from earlier).</p>
        </div>

        <ChartCard t={cardTheme} title="Position Battles" subtitle="Every game split slot by slot: where each manager wins and loses their matchups, and which positions decided games on their own. Hover a cell.">
          {lineupWeekly ? <PositionBattles data={lineupWeekly} keep={keepLineup} colorOf={colorByName} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} /> : loadingLineups}
        </ChartCard>

        <ChartCard t={cardTheme} title="Points Left on the Bench" subtitle="How close each manager's lineups came to the best one their roster allowed, and the losses one swap would have won. Hover a row.">
          {lineupWeekly ? <BenchPoints data={lineupWeekly} keep={keepLineup} colorOf={colorByName} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} /> : loadingLineups}
        </ChartCard>

        <ChartCard t={cardTheme} title="Start / Sit Skill" subtitle="Did the manager's lineup calls beat just following ESPN's projections? Hover a row for the best and worst call.">
          {lineupWeekly ? <StartSit data={lineupWeekly} keep={keepLineup} colorOf={colorByName} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} /> : loadingLineups}
        </ChartCard>

        <ChartCard t={cardTheme} title="Luck vs. Projections" subtitle="Wins compared with what each week's projected matchup said, and whose players (or opponents) beat their projections. Hover a row for the upsets.">
          {lineupWeekly ? <ProjectionLuck data={lineupWeekly} keep={keepLineup} colorOf={colorByName} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} /> : loadingLineups}
        </ChartCard>

        <ChartCard t={cardTheme} title="Kickers & Defenses: Stream or Hold" subtitle="Does cycling through kickers and defenses beat sticking with one? Hover a dot.">
          {lineupWeekly ? <Streaming data={lineupWeekly} keep={keepLineup} colorOf={colorByName} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} /> : loadingLineups}
        </ChartCard>
        </>}

        {tab === 'league' && <>
        <ChartCard t={cardTheme} title="All-Play Race" subtitle="Running all-play win % week by week, one panel per season. Thick line = that year's champion. Hover a line to pull it forward.">
          <AllPlayRace weeks={weekly} selected={null} colorOf={managerColor} d={d} text={text} muted={muted} border={border} effectiveMobile={effectiveMobile} />
        </ChartCard>

        {/* Chart 1: League avg PPG */}
        <ChartCard t={cardTheme} title="League Average PPG" subtitle="Mean score per game across all teams each season">
          <ResponsiveContainer width="100%" height={chartHeight}>
            <LineChart data={leagueAvgPPG} margin={{ top: 8, right: 16, left: 0, bottom: 0 }} style={{ cursor: 'pointer' }} onClick={st => st?.activeLabel != null && drillRef.current.open({ type: 'season', year: Number(st.activeLabel) })}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="year" tick={{ fill: muted, fontSize: 11 }} axisLine={{ stroke: border }} tickLine={false} />
              <YAxis tick={{ fill: muted, fontSize: 11 }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
              <Tooltip wrapperStyle={centeredTooltip} contentStyle={tooltipStyle} />
              <Line type="monotone" dataKey="avg" stroke={gold} strokeWidth={2} dot={{ fill: gold, r: 4 }} activeDot={{ r: 6 }} name="Avg PPG" />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Chart 2: Score variance */}
        <ChartCard t={cardTheme}
          title="Score Variance (Boom or Bust)"
          subtitle="Average weekly score standard deviation per season — higher = more unpredictable"
          filters={
            <>
              <select value={varianceManager} onChange={e => setVarianceManager(e.target.value)} style={selectStyle}>
                <option value="all">All Managers</option>
                {allManagers.map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}
              </select>
              <select value={varianceYearFrom} onChange={e => setVarianceYearFrom(e.target.value)} style={selectStyle}>
                <option value="all">From Year</option>
                {allYears.map(yr => <option key={yr} value={yr}>{yr}</option>)}
              </select>
              <select value={varianceYearTo} onChange={e => setVarianceYearTo(e.target.value)} style={selectStyle}>
                <option value="all">To Year</option>
                {allYears.map(yr => <option key={yr} value={yr}>{yr}</option>)}
              </select>
            </>
          }
        >
          <ResponsiveContainer width="100%" height={chartHeight}>
            <BarChart data={varianceData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="year" tick={{ fill: muted, fontSize: 11 }} axisLine={{ stroke: border }} tickLine={false} />
              <YAxis tick={{ fill: muted, fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip wrapperStyle={centeredTooltip} contentStyle={tooltipStyle} />
              <Bar dataKey="variance" fill={d ? '#4285F4' : '#1e3a8a'} name="Std Dev" radius={[2, 2, 0, 0]} style={{ cursor: 'pointer' }} onClick={e => e?.year != null && drillRef.current.open(varianceManager === 'all' ? { type: 'season', year: Number(e.year) } : { type: 'team', mgr: varianceManager, year: Number(e.year) })} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        </>}
      </div>
    </div>
    </DrillProvider>
  )
}
