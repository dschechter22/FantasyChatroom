'use client'
import { useState, useEffect, useMemo } from 'react'
import { supabase, LEAGUE_ID, fetchAll } from '../../lib/supabase'
import Nav from '../../components/Nav'
import { useLayout } from '../../hooks/useLayout'
import { useSortableTable } from '../../hooks/useSortableTable'
import {
  isPlayed, buildRatings, simulateFutures,
  projectedStarterPoints, fmtSpread, leagueBaseline,
} from '../../lib/predictions'
import { REG_SEASON_WEEKS, buildFixtures } from '../../lib/schedule'
import { groupEntriesByTeam } from '../../lib/rosters'
import { gradeWeek, modelRecord, superlatives } from '../../lib/postweek'
import { seedOrder, buildBracket, simulateBracket, ROUND_NAMES } from '../../lib/playoffs'
export const dynamic = 'force-dynamic'

const SIMS = 5000
const pct = p => `${(p * 100).toFixed(1)}%`
const seasonLabel = year => `${year}-${String(year + 1).slice(2)}`
const signed = n => `${n > 0 ? '+' : ''}${n.toFixed(1)}`

export default function PostweekPage() {
  const { d, effectiveMobile, bg, text, muted, border, cardBg, rowAlt, green, red, gold } = useLayout()

  const [mounted, setMounted] = useState(false)
  const [seasons, setSeasons] = useState([])
  const [selectedYear, setSelectedYear] = useState(null)
  const [teams, setTeams] = useState([])
  const [matchups, setMatchups] = useState([])
  const [poGames, setPoGames] = useState([])
  const [rosterProj, setRosterProj] = useState({})
  const [baseline, setBaseline] = useState(null)
  const [loading, setLoading] = useState(true)

  const [week, setWeek] = useState(null)
  const [swing, setSwing] = useState(null)
  const [simming, setSimming] = useState(false)

  useEffect(() => { setMounted(true) }, [])

  useEffect(() => {
    supabase.from('seasons').select('year, season_number').eq('league_id', LEAGUE_ID).order('year', { ascending: false })
      .then(({ data }) => {
        setSeasons(data || [])
        if (data?.length) setSelectedYear(data[0].year)
        else setLoading(false)
      })
  }, [])

  useEffect(() => {
    if (!selectedYear) return
    setLoading(true)
    setWeek(null)
    Promise.all([
      fetchAll(() => supabase.from('matchups')
        .select('*, home_team:home_team_id(id, team_name), away_team:away_team_id(id, team_name), season:season_id(year)')
        .eq('league_id', LEAGUE_ID).eq('is_playoff', false)),
      supabase.from('teams')
        .select('*, manager:manager_id(name, slug, id), season:season_id(year)')
        .eq('league_id', LEAGUE_ID),
      fetchAll(() => supabase.from('matchups')
        .select('*, home_team:home_team_id(id, team_name), away_team:away_team_id(id, team_name), season:season_id(year)')
        .eq('league_id', LEAGUE_ID).or('is_playoff.eq.true,is_consolation.eq.true,is_mol_bowl.eq.true')),
    ]).then(async ([mRes, tRes, pRes]) => {
      const t = (tRes.data || []).filter(x => x.season?.year === selectedYear)
      setTeams(t)
      setMatchups((mRes.data || []).filter(x => x.season?.year === selectedYear))
      setPoGames((pRes.data || []).filter(x => x.season?.year === selectedYear))
      // Earlier seasons set the scoring scale for this one without saying
      // anything about any individual team.
      setBaseline(leagueBaseline((mRes.data || []).filter(x => x.season?.year < selectedYear)))
      if (t.length) {
        const { data } = await supabase.from('roster_entries')
          .select('team_id, avg_pts, stats, player:player_id(position)')
          .in('team_id', t.map(x => x.id))
        const byTeam = groupEntriesByTeam(data || [])
        setRosterProj(Object.fromEntries(Object.entries(byTeam).map(([k, v]) => [k, projectedStarterPoints(v)])))
      } else {
        setRosterProj({})
      }
      setLoading(false)
    })
  }, [selectedYear])

  const isCurrentSeason = seasons.length > 0 && selectedYear === seasons[0].year
  // Regular-season weeks, then any playoff weeks with results in.
  const playedWeeks = useMemo(
    () => [...new Set([...matchups, ...poGames].filter(isPlayed).map(m => m.week))].sort((a, b) => a - b),
    [matchups, poGames],
  )

  // Default to the most recent completed week.
  useEffect(() => {
    if (loading) return
    setWeek(playedWeeks.length ? playedWeeks[playedWeeks.length - 1] : null)
  }, [playedWeeks, loading])

  const fixtures = useMemo(
    () => buildFixtures({ matchups, teams, useFixed: isCurrentSeason }),
    [matchups, teams, isCurrentSeason],
  )

  const regWeeks = Math.max(
    matchups.length ? Math.max(...matchups.map(m => m.week)) : 0,
    isCurrentSeason ? REG_SEASON_WEEKS : 0,
  ) || REG_SEASON_WEEKS

  const isPO = !!week && week > regWeeks
  const games = useMemo(
    () => (week ? gradeWeek({ teams, matchups, rosterProj, baseline, week, games: isPO ? poGames : undefined }) : []),
    [teams, matchups, poGames, rosterProj, baseline, week, isPO],
  )

  const awards = useMemo(() => superlatives(games), [games])

  const record = useMemo(
    () => (week ? modelRecord({ teams, matchups, rosterProj, baseline, throughWeek: week }) : null),
    [teams, matchups, rosterProj, baseline, week],
  )

  // Standings picture entering and leaving the week.
  const after = useMemo(
    () => (week ? buildRatings({ teams, matchups, throughWeek: week, rosterProj, baseline }) : null),
    [teams, matchups, rosterProj, baseline, week],
  )

  // Playoff week: title odds entering the week and leaving it.
  const poSwing = useMemo(() => {
    if (!isPO || !after || !after.rows.some(r => r.rating > 0)) return null
    const seeds = seedOrder(after.rows)
    const firstWeek = Math.min(regWeeks + 1, ...poGames.map(m => m.week))
    const args = { seeds, poGames, firstWeek, year: selectedYear }
    const bBefore = buildBracket({ ...args, throughWeek: week - 1 })
    const bAfter = buildBracket({ ...args, throughWeek: week })
    const before = simulateBracket({ bracket: bBefore, ratingsById: after.byId, sims: SIMS })
    const now = simulateBracket({ bracket: bAfter, ratingsById: after.byId, sims: SIMS })
    const round = bAfter.games.find(g => g.week === week)?.round ?? 0
    const rows = Object.keys(now).map(id => ({
      id, name: after.byId[id]?.name || '?', seed: bAfter.seedOf[id],
      final: [before[id].final, now[id].final],
      title: [before[id].title, now[id].title],
      titleDelta: now[id].title - before[id].title,
    })).sort((x, y) => y.title[1] - x.title[1] || x.seed - y.seed)
    return { rows, round }
  }, [isPO, after, poGames, regWeeks, selectedYear, week])

  // Two simulations — the season as it looked before the week, and after it.
  useEffect(() => {
    if (!week || !teams.length || !after || isPO) { setSwing(null); return }
    const before = buildRatings({ teams, matchups, throughWeek: week - 1, rosterProj, baseline })
    if (!after.rows.some(r => r.rating > 0)) { setSwing(null); return }
    setSimming(true)
    const id = setTimeout(() => {
      const run = (rows, fromWeek) => {
        const rest = fixtures.filter(f => f.week >= fromWeek && f.week <= regWeeks)
        const covered = new Set(rest.map(f => f.week))
        let randomWeeks = 0
        for (let w = fromWeek; w <= regWeeks; w++) if (!covered.has(w)) randomWeeks++
        const sched = rest.map(f => ({ homeId: f.homeId, awayId: f.awayId }))
        return Object.fromEntries(
          simulateFutures({ rows, schedule: sched, randomWeeks, sims: SIMS }).map(r => [r.id, r]),
        )
      }
      const b = run(before.rows, week)
      const a = run(after.rows, week + 1)
      setSwing({ before: b, after: a })
      setSimming(false)
    }, 0)
    return () => clearTimeout(id)
  }, [week, teams, matchups, rosterProj, baseline, fixtures, regWeeks, after, isPO])

  const swingRows = useMemo(() => {
    if (!swing || !after) return []
    return after.rows
      .map(r => {
        const b = swing.before[r.id], a = swing.after[r.id]
        if (!b || !a) return null
        return {
          r, name: r.name, wins: r.wins, losses: r.losses,
          playoffs: [b.markets.playoffs.p, a.markets.playoffs.p],
          bye: [b.markets.bye.p, a.markets.bye.p],
          title: [b.markets.title.p, a.markets.title.p],
          seed: [b.avgSeed, a.avgSeed],
          playoffsDelta: a.markets.playoffs.p - b.markets.playoffs.p,
          byeDelta: a.markets.bye.p - b.markets.bye.p,
          titleDelta: a.markets.title.p - b.markets.title.p,
          seedDelta: b.avgSeed - a.avgSeed,
        }
      })
      .filter(Boolean)
      .sort((x, y) => Math.abs(y.playoffs[1] - y.playoffs[0]) - Math.abs(x.playoffs[1] - x.playoffs[0]))
  }, [swing, after])

  const luckRows = useMemo(() => {
    if (!after) return []
    const n = after.rows.length
    const wk = after.weeksPlayed
    return after.rows
      .map(r => {
        const apGames = wk * (n - 1)
        const apW = Math.round(r.allPlayWinPct * apGames)
        return { ...r, apW, apL: apGames - apW, expWins: r.allPlayWinPct * (r.wins + r.losses) }
      })
      .sort((a, b) => b.allPlayWinPct - a.allPlayWinPct)
  }, [after])

  const gamesTable = useSortableTable(
    games.map(g => ({ ...g, matchupName: `${g.a.name} vs ${g.b.name}` })),
    {},
  )
  const swingTable = useSortableTable(swingRows, { defaultKey: 'playoffsDelta', defaultDir: 'desc' })
  const luckTable = useSortableTable(luckRows, { defaultKey: 'allPlayWinPct', defaultDir: 'desc' })

  if (!mounted) return null

  const inp = { background: d ? '#2b3242' : '#e8e4dc', border: `1px solid ${border}`, color: text, padding: '8px 14px', fontSize: '13px', fontFamily: "'Inter', sans-serif", outline: 'none', cursor: 'pointer' }
  const hStyle = (align = 'right') => ({ padding: '10px 12px', fontSize: '9px', letterSpacing: '0.14em', textTransform: 'uppercase', color: muted, textAlign: align, borderBottom: `1px solid ${border}`, fontWeight: '500', whiteSpace: 'nowrap' })
  const cStyle = (align = 'right') => ({ padding: '12px', fontSize: '13px', textAlign: align, borderBottom: `1px solid ${border}`, color: text, whiteSpace: 'nowrap' })
  const SectionLabel = ({ children }) => (
    <p style={{ fontSize: '10px', letterSpacing: '0.25em', textTransform: 'uppercase', color: muted, marginBottom: '18px' }}>{children}</p>
  )
  const Delta = ({ from, to, fmt = pct, invert = false }) => {
    const diff = to - from
    const good = invert ? diff < 0 : diff > 0
    const flat = Math.abs(diff) < 0.0005
    return (
      <div>
        <div style={{ fontSize: '13px', fontWeight: '600', color: text }}>{fmt(to)}</div>
        <div style={{ fontSize: '10px', color: flat ? muted : good ? green : red }}>
          {flat ? '—' : `${diff > 0 ? '▲' : '▼'} ${fmt(Math.abs(diff))}`}
        </div>
      </div>
    )
  }

  return (
    <div style={{ background: bg, minHeight: '100vh', color: text, fontFamily: "'Inter', sans-serif" }}>
      <Nav />
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: effectiveMobile ? '90px 16px 60px' : '120px 24px 80px' }}>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? '36px' : 'clamp(40px, 6vw, 72px)', fontWeight: '400', letterSpacing: '-0.02em', marginBottom: '8px' }}>
          Postweek
        </h1>
        <p style={{ color: muted, fontSize: '13px', marginBottom: '32px', maxWidth: '680px', lineHeight: 1.7 }}>
          What the week actually did — how the results moved the playoff picture, who got the schedule they deserved,
          and whether the lines held up.
        </p>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '32px', flexWrap: 'wrap' }}>
          <select value={selectedYear ?? ''} onChange={e => setSelectedYear(parseInt(e.target.value))} style={inp}>
            {seasons.map(s => <option key={s.year} value={s.year}>{seasonLabel(s.year)} — Year {s.season_number}</option>)}
          </select>
          <select value={week ?? ''} onChange={e => setWeek(parseInt(e.target.value))} style={inp} disabled={!playedWeeks.length}>
            {playedWeeks.map(w => {
              const r = w - regWeeks - 1
              return <option key={w} value={w}>Week {w}{r >= 0 && ROUND_NAMES[r] ? ` · ${ROUND_NAMES[r]}` : ''}</option>
            })}
          </select>
          {simming && <span style={{ fontSize: '10px', letterSpacing: '0.16em', textTransform: 'uppercase', color: muted }}>Simulating…</span>}
        </div>

        {loading && <p style={{ color: muted, fontSize: '14px' }}>Loading…</p>}

        {!loading && !playedWeeks.length && (
          <p style={{ color: muted, fontSize: '13px' }}>
            No completed weeks yet for {seasonLabel(selectedYear)} — this fills in once results are in.
          </p>
        )}

        {!loading && week && (
          <>
            {/* ── SUPERLATIVES ── */}
            {awards.length > 0 && (
              <div style={{ marginBottom: '48px' }}>
                <SectionLabel>Week {week} Awards</SectionLabel>
                <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr 1fr' : `repeat(${awards.length}, 1fr)`, gap: '1px', background: border }}>
                  {awards.map(a => (
                    <div key={a.label} style={{ background: cardBg, padding: '16px' }}>
                      <div style={{ fontSize: '9px', letterSpacing: '0.16em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>{a.label}</div>
                      <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '22px', color: text, marginBottom: '2px' }}>{a.value}</div>
                      <div style={{ fontSize: '12px', color: text, marginBottom: '2px' }}>{a.who}</div>
                      <div style={{ fontSize: '11px', color: muted }}>{a.note}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── RESULTS VS THE LINE ── */}
            <div style={{ marginBottom: '48px' }}>
              <SectionLabel>Week {week} Results vs the Line</SectionLabel>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                  <thead>
                    <tr style={{ background: cardBg }}>
                      <th style={{ ...hStyle('left'), cursor: 'pointer', userSelect: 'none' }} {...gamesTable.thSort('matchupName', 'Matchup')} />
                      <th style={hStyle()}>Result</th>
                      <th style={hStyle()}>Spread</th>
                      <th style={{ ...hStyle(), cursor: 'pointer', userSelect: 'none' }} {...gamesTable.thSort('atsMargin', 'ATS')} />
                      <th style={hStyle()}>Total</th>
                      <th style={{ ...hStyle(), cursor: 'pointer', userSelect: 'none' }} {...gamesTable.thSort('ouMargin', 'O/U')} />
                      <th style={{ ...hStyle(), cursor: 'pointer', userSelect: 'none' }} {...gamesTable.thSort('pWinner', 'Model')} />
                    </tr>
                  </thead>
                  <tbody>
                    {gamesTable.rows.map((g, i) => (
                      <tr key={g.id} style={{ background: i % 2 === 0 ? 'transparent' : rowAlt }}>
                        <td style={{ ...cStyle('left'), fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>
                          {g.a.name} <span style={{ fontSize: '11px', color: muted, fontFamily: "'Inter', sans-serif" }}>vs</span> {g.b.name}
                          {(g.row?.is_consolation || g.row?.is_mol_bowl) && (
                            <span style={{ fontSize: '9px', letterSpacing: '0.12em', textTransform: 'uppercase', color: muted, fontFamily: "'Inter', sans-serif", marginLeft: '8px' }}>
                              {g.row.is_mol_bowl ? 'Mol Bowl' : 'Consolation'}
                            </span>
                          )}
                        </td>
                        <td style={cStyle()}>
                          <span style={{ fontWeight: '600' }}>{g.sA.toFixed(2)}</span>
                          <span style={{ color: muted }}> – </span>
                          <span style={{ fontWeight: '600' }}>{g.sB.toFixed(2)}</span>
                        </td>
                        <td style={{ ...cStyle(), color: muted }}>{g.a.name} {fmtSpread(g.line.spread)}</td>
                        <td style={{ ...cStyle(), color: g.ats === 'push' ? muted : text }}>
                          {g.ats === 'push' ? 'Push' : `${g.ats === 'a' ? g.a.name : g.b.name} by ${Math.abs(g.atsMargin).toFixed(1)}`}
                        </td>
                        <td style={{ ...cStyle(), color: muted }}>{g.line.total.toFixed(1)}</td>
                        <td style={cStyle()}>
                          <span style={{ color: g.ou === 'push' ? muted : text }}>{g.ou === 'push' ? 'Push' : g.ou === 'over' ? 'Over' : 'Under'}</span>
                          <span style={{ color: muted, fontSize: '11px' }}> {signed(g.ouMargin)}</span>
                        </td>
                        <td style={{ ...cStyle(), color: g.favHit === false ? red : g.favHit ? green : muted }}>
                          {g.favHit === null ? 'Pick' : g.favHit ? 'Hit' : 'Miss'}
                          <span style={{ color: muted, fontSize: '11px' }}> · {pct(g.pWinner)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p style={{ fontSize: '11px', color: muted, marginTop: '10px', lineHeight: 1.7 }}>
                Lines are rebuilt from what was known entering Week {week} — no result informs the number that priced it.
                &ldquo;Model&rdquo; is whether the favored side won, with the win probability it was given.
              </p>
            </div>

            {/* ── PLAYOFF WEEK: TITLE ODDS SWING ── */}
            {poSwing && (
              <div style={{ marginBottom: '48px' }}>
                <SectionLabel>What Week {week} Changed · {ROUND_NAMES[poSwing.round]}</SectionLabel>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                    <thead>
                      <tr style={{ background: cardBg }}>
                        <th style={hStyle('left')}>Team</th>
                        <th style={hStyle('center')}>Seed</th>
                        {poSwing.round < 2 && <th style={hStyle()}>Make Final</th>}
                        <th style={hStyle()}>Title</th>
                      </tr>
                    </thead>
                    <tbody>
                      {poSwing.rows.map((s, i) => (
                        <tr key={s.id} style={{ background: i % 2 === 0 ? 'transparent' : rowAlt, opacity: s.title[1] === 0 && s.final[1] === 0 ? 0.55 : 1 }}>
                          <td style={{ ...cStyle('left'), fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>
                            {s.name}
                            {s.title[1] === 1 && <span style={{ marginLeft: '8px' }}>🏆</span>}
                            {s.title[1] === 0 && s.title[0] > 0 && <span style={{ fontSize: '10px', color: red, marginLeft: '8px', fontFamily: "'Inter', sans-serif" }}>eliminated</span>}
                          </td>
                          <td style={cStyle('center')}>#{s.seed}</td>
                          {poSwing.round < 2 && <td style={cStyle()}><Delta from={s.final[0]} to={s.final[1]} /></td>}
                          <td style={cStyle()}><Delta from={s.title[0]} to={s.title[1]} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p style={{ fontSize: '11px', color: muted, marginTop: '10px', lineHeight: 1.7 }}>
                  The rest of the bracket played out {SIMS.toLocaleString()} times before Week {week} and again after it, from
                  regular-season form. No reseeding: the 1 seed meets the 4/5 winner and the 2 seed meets the 3/6 winner.
                </p>
              </div>
            )}

            {/* ── PLAYOFF ODDS SWING ── */}
            {!isPO && <div style={{ marginBottom: '48px' }}>
              <SectionLabel>What Week {week} Changed</SectionLabel>
              {!swing && !simming && <p style={{ fontSize: '13px', color: muted }}>Not enough results yet to simulate the rest of the season.</p>}
              {swing && (
                <>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                      <thead>
                        <tr style={{ background: cardBg }}>
                          <th style={{ ...hStyle('left'), cursor: 'pointer', userSelect: 'none' }} {...swingTable.thSort('name', 'Team')} />
                          <th style={{ ...hStyle('center'), cursor: 'pointer', userSelect: 'none' }} {...swingTable.thSort('wins', 'W-L')} />
                          <th style={{ ...hStyle(), cursor: 'pointer', userSelect: 'none' }} {...swingTable.thSort('playoffsDelta', 'Playoffs')} />
                          <th style={{ ...hStyle(), cursor: 'pointer', userSelect: 'none' }} {...swingTable.thSort('byeDelta', 'Bye')} />
                          <th style={{ ...hStyle(), cursor: 'pointer', userSelect: 'none' }} {...swingTable.thSort('titleDelta', 'Title')} />
                          <th style={{ ...hStyle(), cursor: 'pointer', userSelect: 'none' }} {...swingTable.thSort('seedDelta', 'Proj Seed')} />
                        </tr>
                      </thead>
                      <tbody>
                        {swingTable.rows.map((s, i) => (
                          <tr key={s.r.id} style={{ background: i % 2 === 0 ? 'transparent' : rowAlt }}>
                            <td style={{ ...cStyle('left'), fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>
                              {s.r.name}
                              <div style={{ fontSize: '11px', color: muted, fontFamily: "'Inter', sans-serif" }}>{s.r.teamName}</div>
                            </td>
                            <td style={cStyle('center')}>{s.r.wins}-{s.r.losses}</td>
                            <td style={cStyle()}><Delta from={s.playoffs[0]} to={s.playoffs[1]} /></td>
                            <td style={cStyle()}><Delta from={s.bye[0]} to={s.bye[1]} /></td>
                            <td style={cStyle()}><Delta from={s.title[0]} to={s.title[1]} /></td>
                            <td style={cStyle()}><Delta from={s.seed[0]} to={s.seed[1]} fmt={n => n.toFixed(1)} invert /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p style={{ fontSize: '11px', color: muted, marginTop: '10px', lineHeight: 1.7 }}>
                    Each row is the season simulated {SIMS.toLocaleString()} times before Week {week} and again after it, sorted by
                    who moved most. Seed is average finish, so a lower number is better.
                  </p>
                </>
              )}
            </div>}

            {/* ── LUCK ── */}
            {!isPO && after && after.weeksPlayed > 0 && (
              <div style={{ marginBottom: '48px' }}>
                <SectionLabel>Record vs Deserved — through Week {week}</SectionLabel>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                    <thead>
                      <tr style={{ background: cardBg }}>
                        <th style={{ ...hStyle('left'), cursor: 'pointer', userSelect: 'none' }} {...luckTable.thSort('name', 'Team')} />
                        <th style={{ ...hStyle('center'), cursor: 'pointer', userSelect: 'none' }} {...luckTable.thSort('wins', 'Record')} />
                        <th style={hStyle('center')}>All-Play</th>
                        <th style={{ ...hStyle(), cursor: 'pointer', userSelect: 'none' }} {...luckTable.thSort('allPlayWinPct', 'All-Play %')} />
                        <th style={{ ...hStyle(), cursor: 'pointer', userSelect: 'none' }} {...luckTable.thSort('expWins', 'Deserved W')} />
                        <th style={{ ...hStyle(), cursor: 'pointer', userSelect: 'none' }} {...luckTable.thSort('luck', 'Luck')} />
                      </tr>
                    </thead>
                    <tbody>
                      {luckTable.rows.map((r, i) => (
                        <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : rowAlt }}>
                          <td style={{ ...cStyle('left'), fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>{r.name}</td>
                          <td style={cStyle('center')}>{r.wins}-{r.losses}</td>
                          <td style={{ ...cStyle('center'), color: muted }}>{r.apW}-{r.apL}</td>
                          <td style={cStyle()}>{pct(r.allPlayWinPct)}</td>
                          <td style={cStyle()}>{r.expWins.toFixed(1)}</td>
                          <td style={{ ...cStyle(), color: r.luck > 0.5 ? green : r.luck < -0.5 ? red : muted, fontWeight: '600' }}>
                            {signed(r.luck)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p style={{ fontSize: '11px', color: muted, marginTop: '10px', lineHeight: 1.7 }}>
                  All-play is the record you&rsquo;d hold if you played every other team every week. Deserved wins is that rate over
                  your games played; luck is real wins minus deserved. A big positive number means the schedule has been kind.
                </p>
              </div>
            )}

            {/* ── MODEL SCORECARD ── */}
            {record && record.games > 0 && (
              <div>
                <SectionLabel>Line Accuracy — regular season through Week {Math.min(week, regWeeks)}</SectionLabel>
                <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr 1fr' : 'repeat(4, 1fr)', gap: '1px', background: border, marginBottom: '14px' }}>
                  <div style={{ background: cardBg, padding: '18px' }}>
                    <div style={{ fontSize: '9px', letterSpacing: '0.16em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>Favorites</div>
                    <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '26px', color: text }}>{record.fav.w}-{record.fav.l}</div>
                    <div style={{ fontSize: '11px', color: record.favPct > 0.5 ? green : muted }}>{pct(record.favPct)} straight up</div>
                  </div>
                  <div style={{ background: cardBg, padding: '18px' }}>
                    <div style={{ fontSize: '9px', letterSpacing: '0.16em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>Over / Under</div>
                    <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '26px', color: text }}>{record.ou.over}-{record.ou.under}</div>
                    <div style={{ fontSize: '11px', color: muted }}>
                      {record.ou.over === record.ou.under ? 'dead even' : record.ou.over > record.ou.under ? 'totals set low' : 'totals set high'}
                    </div>
                  </div>
                  <div style={{ background: cardBg, padding: '18px' }}>
                    <div style={{ fontSize: '9px', letterSpacing: '0.16em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>Brier Score</div>
                    <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '26px', color: text }}>{record.brier?.toFixed(3)}</div>
                    <div style={{ fontSize: '11px', color: record.brier < 0.25 ? green : red }}>
                      {record.brier < 0.25 ? 'beats a coin flip' : 'worse than a coin flip'}
                    </div>
                  </div>
                  <div style={{ background: cardBg, padding: '18px' }}>
                    <div style={{ fontSize: '9px', letterSpacing: '0.16em', textTransform: 'uppercase', color: muted, marginBottom: '8px' }}>Games Priced</div>
                    <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '26px', color: text }}>{record.games}</div>
                    <div style={{ fontSize: '11px', color: muted }}>over {record.weeks} week{record.weeks === 1 ? '' : 's'}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '10px' }}>
                  {record.byWeek.map(w => {
                    const good = w.favW > w.favL
                    const even = w.favW === w.favL
                    return (
                      <div key={w.week} title={`Week ${w.week}: ${w.favW}-${w.favL}`} style={{ border: `1px solid ${even ? border : good ? green : red}`, color: even ? muted : good ? green : red, padding: '6px 10px', fontSize: '11px', minWidth: '54px', textAlign: 'center' }}>
                        <div style={{ fontSize: '9px', color: muted, letterSpacing: '0.1em' }}>W{w.week}</div>
                        {w.favW}-{w.favL}
                      </div>
                    )
                  })}
                </div>
                <p style={{ fontSize: '11px', color: muted, lineHeight: 1.7, maxWidth: '760px' }}>
                  Brier scores a probability forecast against what happened — 0 is perfect, 0.25 is what you&rsquo;d get by calling
                  every game a coin flip, and lower is better. Week 1 is included and is the hardest week to price, since nothing but
                  roster projection exists to go on.
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
