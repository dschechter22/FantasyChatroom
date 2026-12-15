'use client'
// One manager's whole career on one page: record and trophies, power score by
// season, every season's finish, head-to-head against everyone, playoff games,
// draft habits and lineup efficiency.
import { useState, useEffect, useMemo } from 'react'
import { supabase, fetchAll, LEAGUE_ID } from '../../../lib/supabase'
import Nav from '../../../components/Nav'
import { useLayout } from '../../../hooks/useLayout'
import { useSortableTable } from '../../../hooks/useSortableTable'
import { powerRows } from '../../../components/PowerScoreCharts'
import { SvgTip } from '../../../components/ChartTip'
import { loadLineupWeekly, lineupEfficiency } from '../../../lib/lineupWeekly'
export const dynamic = 'force-dynamic'

const POS_COLOR = { QB: '#4285F4', RB: '#34A853', WR: '#FBBC04', TE: '#EA4335', K: '#46BDC6', 'D/ST': '#7BAAF7' }
const ordinal = n => { if (n == null) return '—'; const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]) }
const played = m => (m.home_score ?? 0) > 0 || (m.away_score ?? 0) > 0

export default function ManagerProfile({ params }) {
  const slug = decodeURIComponent(params.slug)
  const { d, effectiveMobile, bg, text, muted, border, cardBg, rowAlt, green, red, gold, accent } = useLayout()
  const [mounted, setMounted] = useState(false)
  const [data, setData] = useState(null)
  const [lw, setLw] = useState(null)
  const [tip, setTip] = useState(null)

  useEffect(() => { setMounted(true) }, [])
  useEffect(() => {
    (async () => {
      const [{ data: managers }, { data: teams }, { data: matchups }, picksRes] = await Promise.all([
        supabase.from('managers').select('id, name, slug').eq('league_id', LEAGUE_ID),
        supabase.from('teams').select('*, manager:manager_id(id, name, slug), season:season_id(year)').eq('league_id', LEAGUE_ID).limit(1000),
        fetchAll(() => supabase.from('matchups').select('id, week, home_score, away_score, is_playoff, is_consolation, is_mol_bowl, season:season_id(year), home_team:home_team_id(id, manager_id), away_team:away_team_id(id, manager_id)').eq('league_id', LEAGUE_ID)),
        fetchAll(() => supabase.from('draft_picks').select('id, season, round, overall_pick, manager_name, position, player_name').eq('league_id', LEAGUE_ID)),
      ])
      setData({ managers: managers || [], teams: teams || [], matchups: matchups || [], picks: picksRes.data || [] })
    })()
    loadLineupWeekly().then(setLw)
  }, [])

  const me = data?.managers.find(m => m.slug === slug)

  const view = useMemo(() => {
    if (!data || !me) return null
    const { teams, matchups, managers, picks } = data
    const mgrName = Object.fromEntries(managers.map(m => [m.id, m.name]))
    const mgrSlug = Object.fromEntries(managers.map(m => [m.id, m.slug]))
    const myTeams = teams.filter(t => t.manager?.id === me.id).sort((a, b) => b.season.year - a.season.year)
    const regular = matchups.filter(m => !m.is_playoff && !m.is_consolation && !m.is_mol_bowl)
    const power = powerRows(teams, regular)
    const powerById = Object.fromEntries(power.map(r => [r.id, r]))

    // every game from this manager's side
    const games = matchups.filter(played).flatMap(m => {
      const h = m.home_team?.manager_id, a = m.away_team?.manager_id
      if (h !== me.id && a !== me.id) return []
      const home = h === me.id
      const s = home ? m.home_score : m.away_score, o = home ? m.away_score : m.home_score
      const kind = m.is_mol_bowl ? 'Mol Bowl' : m.is_consolation ? 'Consolation' : m.is_playoff ? 'Playoffs' : 'Regular'
      return [{ id: m.id, year: m.season?.year, week: m.week, opp: home ? a : h, s, o, won: s > o, tie: s === o, kind }]
    })

    const reg = games.filter(g => g.kind === 'Regular')
    const po = games.filter(g => g.kind === 'Playoffs')
    const w = reg.filter(g => g.won).length, l = reg.filter(g => !g.won && !g.tie).length
    const done = myTeams.filter(t => t.final_standing != null)
    const titles = myTeams.filter(t => t.playoff_result === 'Champion').map(t => t.season.year)
    const finals = myTeams.filter(t => ['Champion', 'Runner Up'].includes(t.playoff_result)).length
    const playoffs = myTeams.filter(t => t.made_playoffs).length
    const mols = myTeams.filter(t => /mol bowl loser|sacko/i.test(t.playoff_result || '')).map(t => t.season.year)

    // head to head
    const h2h = {}
    games.filter(g => g.kind === 'Regular' || g.kind === 'Playoffs').forEach(g => {
      const r = (h2h[g.opp] ||= { opp: g.opp, name: mgrName[g.opp] || '?', slug: mgrSlug[g.opp], w: 0, l: 0, pf: 0, pa: 0, n: 0, poW: 0, poL: 0, last: null })
      r.n++; r.pf += g.s; r.pa += g.o
      if (g.won) r.w++; else if (!g.tie) r.l++
      if (g.kind === 'Playoffs') { if (g.won) r.poW++; else r.poL++ }
      if (!r.last || g.year > r.last.year || (g.year === r.last.year && g.week > r.last.week)) r.last = g
    })
    const h2hRows = Object.values(h2h).map(r => ({ ...r, pct: r.n ? r.w / r.n : 0, margin: r.n ? (r.pf - r.pa) / r.n : 0 }))

    // seasons
    const seasons = myTeams.map(t => {
      const p = powerById[t.id]
      const g = reg.filter(x => x.year === t.season.year)
      return {
        id: t.id, year: t.season.year, team: t.team_name, w: t.wins, l: t.losses, pf: t.points_for,
        ppg: g.length ? g.reduce((s, x) => s + x.s, 0) / g.length : null,
        power: p?.score ?? null, powerRank: p?.rank ?? null, of: p?.of ?? null,
        finish: t.final_standing, result: t.playoff_result || (t.final_standing == null ? 'In progress' : t.made_playoffs ? 'Playoffs' : 'Missed playoffs'),
      }
    })

    // draft habits
    const mine = picks.filter(p => p.manager_name === me.name).map(p => ({ ...p, season: +p.season, round: +p.round }))
    const years = [...new Set(mine.map(p => p.season))].sort((a, b) => b - a)
    const firstAt = pos => {
      const rs = years.map(y => mine.filter(p => p.season === y && p.position === pos).reduce((lo, p) => Math.min(lo, p.round), Infinity)).filter(Number.isFinite)
      return rs.length ? rs.reduce((s, v) => s + v, 0) / rs.length : null
    }
    const early = mine.filter(p => p.round <= 3)
    const mix = ['QB', 'RB', 'WR', 'TE'].map(pos => [pos, early.length ? early.filter(p => p.position === pos).length / early.length : 0])
    const r1 = years.map(y => mine.find(p => p.season === y && p.round === 1)).filter(Boolean)

    return {
      seasons, h2hRows, po, w, l, titles, finals, playoffs, mols, done: done.length, years,
      ppg: reg.length ? reg.reduce((s, g) => s + g.s, 0) / reg.length : 0,
      poW: po.filter(g => g.won).length, poL: po.filter(g => !g.won && !g.tie).length,
      draft: { r1, mix, qb: firstAt('QB'), te: firstAt('TE'), n: years.length },
      mgrName,
    }
  }, [data, me])

  const lineup = useMemo(() => {
    if (!lw || !me) return null
    const all = lineupEfficiency(lw, () => true)
    const mineRow = all.rows.find(r => r.mgr === me.name)
    if (!mineRow) return null
    const rank = all.rows.findIndex(r => r.mgr === me.name) + 1
    return { ...mineRow, rank, of: all.rows.length, lg: all.lg }
  }, [lw, me])

  const h2hTable = useSortableTable(view?.h2hRows || [], { defaultKey: 'pct' })
  const seasonTable = useSortableTable(view?.seasons || [], { defaultKey: 'year' })

  if (!mounted) return null
  const hStyle = (align = 'left') => ({ padding: '9px 12px', fontSize: '10px', letterSpacing: '0.12em', textTransform: 'uppercase', color: muted, textAlign: align, borderBottom: `1px solid ${border}`, fontWeight: 500, whiteSpace: 'nowrap', cursor: 'pointer', userSelect: 'none' })
  const cStyle = (align = 'left') => ({ padding: '10px 12px', fontSize: '13px', textAlign: align, borderBottom: `1px solid ${border}`, color: text, whiteSpace: 'nowrap' })
  const Label = ({ children }) => (
    <p style={{ fontSize: '11px', letterSpacing: '0.25em', textTransform: 'uppercase', color: text, margin: '0 0 16px', borderLeft: `3px solid ${accent}`, paddingLeft: '10px' }}>{children}</p>
  )
  const Stat = ({ label, value, sub, color }) => (
    <div style={{ background: cardBg, padding: '14px 16px', borderTop: `2px solid ${color || border}` }}>
      <div style={{ fontSize: '10px', letterSpacing: '0.18em', textTransform: 'uppercase', color: muted, marginBottom: '6px' }}>{label}</div>
      <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '22px', color: text }}>{value}</div>
      {sub && <div style={{ fontSize: '11px', color: muted, marginTop: '4px' }}>{sub}</div>}
    </div>
  )
  const resultColor = r => (r === 'Champion' ? gold : r === 'Runner Up' ? text : /mol bowl loser|sacko/i.test(r || '') ? red : muted)

  // power score by season chart
  // called as a function, not a component, so hovering doesn't remount it
  const powerArc = () => {
    const pts = [...view.seasons].filter(s => s.power != null).sort((a, b) => a.year - b.year)
    if (pts.length < 2) return null
    const W = effectiveMobile ? 380 : 900, H = 240, L = 36, R = W - 16, T = 16, B = H - 28
    const lo = Math.min(20, ...pts.map(p => p.power)), hi = Math.max(80, ...pts.map(p => p.power))
    const X = i => L + (i / (pts.length - 1)) * (R - L)
    const Y = v => B - (v - lo) / (hi - lo) * (B - T)
    const grid = d ? 'rgba(255,255,255,0.08)' : 'rgba(13,33,82,0.1)'
    return (
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {[25, 50, 75].filter(v => v > lo && v < hi).map(v => (
          <g key={v}>
            <line x1={L} x2={R} y1={Y(v)} y2={Y(v)} stroke={grid} strokeDasharray={v === 50 ? '4 3' : undefined} />
            <text x={L - 6} y={Y(v) + 4} textAnchor="end" fontSize="10" fill={muted}>{v}</text>
          </g>
        ))}
        <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${X(i)},${Y(p.power)}`).join('')} fill="none" stroke={accent} strokeWidth="2.5" />
        {pts.map((p, i) => (
          <g key={p.id} style={{ cursor: 'pointer' }} onMouseEnter={() => setTip(p)} onMouseLeave={() => setTip(null)}>
            <circle cx={X(i)} cy={Y(p.power)} r={p.result === 'Champion' ? 7 : 5} fill={resultColor(p.result) === muted ? accent : resultColor(p.result)} stroke={bg} strokeWidth="2" />
            <text x={X(i)} y={H - 8} textAnchor="middle" fontSize="10" fill={muted}>{effectiveMobile ? `'${String(p.year).slice(2)}` : p.year}</text>
          </g>
        ))}
        {tip && (
          <SvgTip W={W} H={H} d={d} border={border} text={text} muted={muted} lines={[
            { text: `${tip.year} · ${tip.team}` },
            { text: `Power score ${tip.power.toFixed(1)} (#${tip.powerRank} of ${tip.of} all-time)` },
            { text: `${tip.w}-${tip.l} · ${tip.result}` },
          ]} />
        )}
      </svg>
    )
  }

  return (
    <div style={{ background: bg, minHeight: '100vh', color: text, fontFamily: "'Inter', sans-serif" }}>
      <Nav />
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: effectiveMobile ? '90px 16px 60px' : '120px 24px 80px' }}>
        <a href="/managers" style={{ fontSize: '11px', color: muted, textDecoration: 'none', letterSpacing: '0.1em', textTransform: 'uppercase' }}>← All managers</a>
        {!data && <p style={{ color: muted, marginTop: '24px' }}>Loading…</p>}
        {data && !me && <p style={{ color: muted, marginTop: '24px' }}>No manager called “{slug}”.</p>}

        {view && (
          <>
            <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? '40px' : 'clamp(44px, 6vw, 76px)', fontWeight: 400, letterSpacing: '-0.02em', margin: '12px 0 4px' }}>
              {me.name} {view.titles.map(y => <span key={y} title={`${y} champion`} style={{ fontSize: '0.5em' }}>🏆</span>)}
            </h1>
            <p style={{ color: muted, fontSize: '13px', marginBottom: '32px' }}>
              {view.seasons.length} seasons · {view.seasons[view.seasons.length - 1]?.year}–{view.seasons[0]?.year}
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr 1fr' : 'repeat(6, 1fr)', gap: '1px', background: border, marginBottom: '48px' }}>
              <Stat label="Record" value={`${view.w}-${view.l}`} sub={`${((view.w / Math.max(1, view.w + view.l)) * 100).toFixed(1)}% · ${view.ppg.toFixed(1)} PPG`} />
              <Stat label="Titles" value={view.titles.length} sub={view.titles.join(', ') || 'none yet'} color={view.titles.length ? gold : undefined} />
              <Stat label="Finals" value={view.finals} />
              <Stat label="Playoffs" value={`${view.playoffs} of ${view.done}`} sub={`${view.poW}-${view.poL} in playoff games`} />
              <Stat label="Mol Bowl losses" value={view.mols.length} sub={view.mols.join(', ') || 'never'} color={view.mols.length ? red : undefined} />
              <Stat label="Lineup efficiency" value={lineup ? `${lineup.eff.toFixed(1)}%` : '—'} sub={lineup ? `#${lineup.rank} of ${lineup.of} · league ${lineup.lg.toFixed(1)}%` : 'from 2019 on'} />
            </div>

            <div style={{ marginBottom: '48px' }}>
              <Label>Power Score by Season</Label>
              <div style={{ background: cardBg, padding: '16px' }}>{powerArc()}</div>
              <p style={{ fontSize: '11px', color: muted, marginTop: '8px' }}>All-time scale: 50 is an average team-season. Gold = champion, red = Mol Bowl loser. Hover a dot for the season.</p>
            </div>

            <div style={{ marginBottom: '48px' }}>
              <Label>Season by Season</Label>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                  <thead>
                    <tr style={{ background: cardBg }}>
                      <th style={hStyle()} {...seasonTable.thSort('year', 'Year')} />
                      {!effectiveMobile && <th style={hStyle()} {...seasonTable.thSort('team', 'Team')} />}
                      <th style={hStyle('right')} {...seasonTable.thSort('w', 'W-L')} />
                      <th style={hStyle('right')} {...seasonTable.thSort('ppg', 'PPG')} />
                      <th style={hStyle('right')} {...seasonTable.thSort('power', 'Power')} />
                      <th style={hStyle('right')} {...seasonTable.thSort('finish', 'Finish')} />
                      <th style={hStyle()} {...seasonTable.thSort('result', 'Result')} />
                    </tr>
                  </thead>
                  <tbody>
                    {seasonTable.rows.map((s, i) => (
                      <tr key={s.id} style={{ background: i % 2 ? rowAlt : 'transparent' }}>
                        <td style={cStyle()}><a href={`/season?year=${s.year}`} style={{ color: text }}>{s.year}</a></td>
                        {!effectiveMobile && <td style={{ ...cStyle(), color: muted, fontSize: '12px' }}>{s.team}</td>}
                        <td style={cStyle('right')}>{s.w}-{s.l}</td>
                        <td style={cStyle('right')}>{s.ppg != null ? s.ppg.toFixed(1) : '—'}</td>
                        <td style={cStyle('right')}>{s.power != null ? <>{s.power.toFixed(1)} <span style={{ fontSize: '10px', color: muted }}>#{s.powerRank}</span></> : '—'}</td>
                        <td style={cStyle('right')}>{ordinal(s.finish)}</td>
                        <td style={{ ...cStyle(), color: resultColor(s.result), fontWeight: s.result === 'Champion' ? 600 : 400 }}>{s.result}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ marginBottom: '48px' }}>
              <Label>Head to Head</Label>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                  <thead>
                    <tr style={{ background: cardBg }}>
                      <th style={hStyle()} {...h2hTable.thSort('name', 'Opponent')} />
                      <th style={hStyle('right')} {...h2hTable.thSort('pct', 'Record')} />
                      <th style={hStyle('right')} {...h2hTable.thSort('margin', 'Avg Margin')} />
                      <th style={hStyle('right')} {...h2hTable.thSort('poW', 'Playoffs')} />
                      {!effectiveMobile && <th style={{ ...hStyle(), cursor: 'default' }}>Last Meeting</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {h2hTable.rows.map((r, i) => (
                      <tr key={r.opp} style={{ background: i % 2 ? rowAlt : 'transparent' }}>
                        <td style={{ ...cStyle(), fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>
                          {r.slug ? <a href={`/managers/${r.slug}`} style={{ color: text, textDecoration: 'none' }}>{r.name}</a> : r.name}
                        </td>
                        <td style={{ ...cStyle('right'), fontWeight: 600, color: r.w > r.l ? green : r.w < r.l ? red : text }}>{r.w}-{r.l}</td>
                        <td style={{ ...cStyle('right'), color: r.margin >= 0 ? green : red }}>{r.margin >= 0 ? '+' : ''}{r.margin.toFixed(1)}</td>
                        <td style={cStyle('right')}>{r.poW + r.poL ? `${r.poW}-${r.poL}` : '—'}</td>
                        {!effectiveMobile && <td style={{ ...cStyle(), fontSize: '12px', color: muted }}>{r.last ? `${r.last.year} Wk ${r.last.week}: ${r.last.won ? 'W' : 'L'} ${r.last.s.toFixed(1)}–${r.last.o.toFixed(1)}` : '—'}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1fr 1fr', gap: '40px', marginBottom: '48px' }}>
              <div>
                <Label>Playoff Games</Label>
                {view.po.length === 0 && <p style={{ color: muted, fontSize: '13px' }}>No playoff games on file.</p>}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', background: border }}>
                  {[...view.po].sort((a, b) => b.year - a.year || b.week - a.week).map(g => (
                    <div key={g.id} style={{ background: cardBg, padding: '9px 14px', display: 'flex', gap: '10px', fontSize: '13px' }}>
                      <span style={{ color: muted, minWidth: '92px' }}>{g.year} · Wk {g.week}</span>
                      <span style={{ flex: 1 }}>vs {view.mgrName[g.opp] || '?'}</span>
                      <span style={{ fontWeight: 600, color: g.won ? green : red }}>{g.won ? 'W' : 'L'} {g.s.toFixed(1)}–{g.o.toFixed(1)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <Label>Draft Habits</Label>
                {view.draft.n === 0 ? <p style={{ color: muted, fontSize: '13px' }}>No drafts on file.</p> : (
                  <div style={{ background: cardBg, padding: '14px 16px', fontSize: '13px', lineHeight: 1.8 }}>
                    <div style={{ color: muted, fontSize: '11px', marginBottom: '4px' }}>{view.draft.n} drafts on file</div>
                    <div>First QB, on average: <b>{view.draft.qb ? `round ${view.draft.qb.toFixed(1)}` : '—'}</b> · first TE: <b>{view.draft.te ? `round ${view.draft.te.toFixed(1)}` : '—'}</b></div>
                    <div style={{ display: 'flex', height: '10px', margin: '10px 0 4px' }}>
                      {view.draft.mix.map(([pos, share]) => share > 0 && <div key={pos} title={`${pos} ${Math.round(share * 100)}%`} style={{ width: `${share * 100}%`, background: POS_COLOR[pos] }} />)}
                    </div>
                    <div style={{ fontSize: '11px', color: muted }}>Rounds 1–3: {view.draft.mix.map(([pos, s]) => `${pos} ${Math.round(s * 100)}%`).join(' · ')}</div>
                    <div style={{ marginTop: '10px', fontSize: '11px', letterSpacing: '0.15em', textTransform: 'uppercase', color: muted }}>First-round picks</div>
                    {view.draft.r1.map(p => (
                      <div key={p.season} style={{ display: 'flex', gap: '10px' }}>
                        <span style={{ color: muted, minWidth: '40px' }}>{p.season}</span>
                        <span style={{ flex: 1 }}>{p.player_name}</span>
                        <span style={{ color: POS_COLOR[p.position] || muted, fontSize: '11px' }}>{p.position} · #{p.overall_pick}</span>
                      </div>
                    ))}
                    <a href="/drafts" style={{ display: 'inline-block', marginTop: '10px', fontSize: '11px', color: accent }}>Every pick, graded →</a>
                  </div>
                )}
              </div>
            </div>

            {lineup && (
              <p style={{ fontSize: '12px', color: muted, lineHeight: 1.7 }}>
                Lineup efficiency is points scored as a share of the best possible lineup each week (2019 on, regular season and playoffs):
                {' '}{me.name} leaves {lineup.leftPerWk.toFixed(1)} points a week on the bench, and {lineup.couldWin.length} of {lineup.losses} losses
                would have been wins with the best lineup.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
