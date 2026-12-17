'use client'
import { useState, useEffect, useMemo } from 'react'
import { supabase, fetchAll, LEAGUE_ID } from '../../lib/supabase'
import Nav from '../../components/Nav'
import { useLayout } from '../../hooks/useLayout'
import { useSortableTable } from '../../hooks/useSortableTable'
import { gradeMoves } from '../../lib/moveGrades'
import { valuePicks, pickFpts, loadSeasonPoints, SKILL_POS } from '../../lib/draftValue'
import { loadLineupWeekly } from '../../lib/lineupWeekly'
import { buildReportCards, SUBJECTS, GPA } from '../../lib/reportCards'
export const dynamic = 'force-dynamic'

export default function ReportCardsPage() {
  const { d, effectiveMobile, bg, text, muted, border, cardBg, rowAlt, gold, green, red, accent } = useLayout()
  const [mounted, setMounted] = useState(false)
  const [base, setBase] = useState(null)
  const [lw, setLw] = useState(null)
  const [year, setYear] = useState(null)
  const [raw, setRaw] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => { setMounted(true) }, [])
  // every season's teams, games and draft picks, plus this season's points so far
  useEffect(() => {
    (async () => {
      const [{ data: teams, error: tErr }, { data: matchups }, { data: picks }, live] = await Promise.all([
        fetchAll(() => supabase.from('teams')
          .select('id, season_id, team_name, wins, losses, final_standing, playoff_result, made_playoffs, season:season_id(year), manager:manager_id(name)')
          .eq('league_id', LEAGUE_ID)),
        fetchAll(() => supabase.from('matchups')
          .select('week, home_score, away_score, is_playoff, is_consolation, is_mol_bowl, home_team_id, away_team_id')
          .eq('league_id', LEAGUE_ID)),
        fetchAll(() => supabase.from('draft_picks').select('season, round, overall_pick, position, player_name, manager_name').eq('league_id', LEAGUE_ID)),
        loadSeasonPoints(),
      ])
      if (tErr || !teams?.length) { setError('Could not load the league.'); return }
      const rows = (picks || []).map(p => ({ ...p, season: parseInt(p.season), round: parseInt(p.round), overall_pick: parseInt(p.overall_pick) }))
      const valued = valuePicks(rows.map(p => ({ ...p, fpts: SKILL_POS.includes(p.position) ? pickFpts(p, live) : null })))
      setBase({ teams, matchups: matchups || [], picks: valued })
      setYear(y => y ?? Math.max(...teams.map(t => t.season?.year || 0)))
    })()
    loadLineupWeekly().then(setLw)
  }, [])

  // the chosen season's transaction log, for the Moves grade
  useEffect(() => {
    if (!base || !year) return
    setRaw(null)
    const teams = base.teams.filter(t => t.season?.year === year)
    const seasonId = teams[0]?.season_id
    if (!seasonId) { setRaw({ teams, moves: [], entries: [] }); return }
    let live = true
    ;(async () => {
      const ids = teams.map(t => t.id)
      const [{ data: moves }, { data: entries }] = await Promise.all([
        fetchAll(() => supabase.from('roster_moves')
          .select('id, week, move_type, detected_at, txn_key, source, bid, player_id, from_team_id, to_team_id, player:player_id(name, position)')
          .eq('season_id', seasonId)),
        fetchAll(() => supabase.from('roster_entries').select('id, player_id, stats, player:player_id(name, position)').in('team_id', ids)),
      ])
      if (live) setRaw({ teams, moves: moves || [], entries: entries || [] })
    })()
    return () => { live = false }
  }, [base, year])

  const graded = useMemo(() => (raw?.moves.length ? gradeMoves(raw) : null), [raw])
  const report = useMemo(() => (base && year && raw
    ? buildReportCards({ year, teams: base.teams, matchups: base.matchups, lw, picks: base.picks, moveCards: graded?.cards || null })
    : null), [base, year, raw, lw, graded])
  const years = useMemo(() => (base ? [...new Set(base.teams.map(t => t.season?.year).filter(Boolean))].sort((a, b) => b - a) : []), [base])

  const summaryRows = useMemo(() => (report?.cards || []).map(c => ({
    ...c,
    ...Object.fromEntries(SUBJECTS.map(([k]) => [k, c.subjects[k] ? GPA_OF(c.subjects[k].letter) : -1])),
  })), [report])
  const summary = useSortableTable(summaryRows, { defaultKey: 'gpa' })
  const cardTable = useSortableTable(graded?.cards || [], { defaultKey: 'net' })
  const [pickSort, setPickSort] = useState('vpg')
  // per-game needs a few games to mean anything
  const pickList = useMemo(() => {
    const all = graded?.pickups || []
    return (pickSort === 'vpg' ? all.filter(p => p.games >= 3) : [...all].sort((a, b) => b.value - a.value)).slice(0, 15)
  }, [graded, pickSort])

  if (!mounted) return null

  const hStyle = (align = 'left') => ({ padding: '10px 12px', fontSize: '10px', letterSpacing: '0.12em', textTransform: 'uppercase', color: muted, textAlign: align, borderBottom: `1px solid ${border}`, fontWeight: 500, whiteSpace: 'nowrap', cursor: 'pointer', userSelect: 'none' })
  const cStyle = (align = 'left') => ({ padding: '11px 12px', fontSize: '13px', textAlign: align, borderBottom: `1px solid ${border}`, color: text, whiteSpace: 'nowrap' })
  const Label = ({ children }) => (
    <p style={{ fontSize: '11px', letterSpacing: '0.25em', textTransform: 'uppercase', color: text, margin: '0 0 16px', borderLeft: `3px solid ${accent}`, paddingLeft: '10px' }}>{children}</p>
  )
  const gradeColor = g => (!g ? muted : g.startsWith('A') ? green : g.startsWith('B') ? gold : g.startsWith('C') ? muted : red)
  const f1 = v => v.toFixed(1)
  const signed = v => `${v > 0 ? '+' : ''}${v.toFixed(1)}`
  const Letter = ({ g, size = 20 }) => (
    <span style={{ fontFamily: "'Playfair Display', serif", fontSize: `${size}px`, fontWeight: 700, color: gradeColor(g), lineHeight: 1 }}>{g || '—'}</span>
  )
  const jump = id => document.getElementById(`card-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })

  return (
    <div style={{ background: bg, minHeight: '100vh', color: text, fontFamily: "'Inter', sans-serif" }}>
      <Nav />
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: effectiveMobile ? '90px 16px 60px' : '120px 24px 80px' }}>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? '36px' : 'clamp(40px, 6vw, 72px)', fontWeight: 400, letterSpacing: '-0.02em', marginBottom: '8px' }}>
          Report Cards
        </h1>
        <p style={{ color: muted, fontSize: '13px', marginBottom: '24px', maxWidth: '760px', lineHeight: 1.7 }}>
          Every manager&rsquo;s season graded in five subjects. <b style={{ color: text }}>Outcome</b> is where the season ended,
          1st an A+ down to 10th an F (a season still being played is graded on where each team stands now).{' '}
          <b style={{ color: text }}>Power</b> is the power score on its all-time scale, built from PPG, median score and all-play.{' '}
          <b style={{ color: text }}>Draft</b> is the Drafts page grade: what each pick scored against what his draft slot should have.{' '}
          <b style={{ color: text }}>Lineups</b> is correct start %, points scored over the best possible lineup each regular-season week (2019 on).{' '}
          <b style={{ color: text }}>Moves</b> is net value from pickups, trades and drops, for seasons with a transaction log.
          Lineups and Moves are graded on that season&rsquo;s curve. The GPA averages whichever subjects a season has.
        </p>

        {years.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '32px' }}>
            {years.map(y => (
              <button key={y} onClick={() => setYear(y)} style={{ padding: '5px 12px', fontSize: '12px', cursor: 'pointer', background: year === y ? text : 'none', color: year === y ? bg : muted, border: `1px solid ${year === y ? text : border}`, fontFamily: "'Inter', sans-serif" }}>{y}</button>
            ))}
          </div>
        )}

        {error && <p style={{ color: muted }}>{error}</p>}
        {!report && !error && <p style={{ color: muted }}>Loading…</p>}

        {report && (
          <>
            {!report.final && <p style={{ fontSize: '12px', color: muted, margin: '-16px 0 24px' }}>{year} is still being played. Outcome grades are provisional and the rest are season to date.</p>}

            <div style={{ marginBottom: '48px' }}>
              <Label>{year} Grades</Label>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                  <thead>
                    <tr style={{ background: cardBg }}>
                      <th style={hStyle('center')} {...summary.thSort('gpa', 'GPA')} />
                      <th style={hStyle()} {...summary.thSort('manager', 'Manager')} />
                      {SUBJECTS.filter(([k]) => report.has[k]).map(([k, l]) => <th key={k} style={hStyle('center')} {...summary.thSort(k, l)} />)}
                    </tr>
                  </thead>
                  <tbody>
                    {summary.rows.map((c, i) => (
                      <tr key={c.teamId} onClick={() => jump(c.teamId)} style={{ background: i % 2 ? rowAlt : 'transparent', cursor: 'pointer' }}>
                        <td style={cStyle('center')}><Letter g={c.letter} /> <span style={{ fontSize: '11px', color: muted, marginLeft: '4px' }}>{c.gpa != null ? c.gpa.toFixed(2) : ''}</span></td>
                        <td style={{ ...cStyle(), fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>{c.manager} <span style={{ fontSize: '11px', color: muted, fontFamily: "'Inter', sans-serif" }}>{c.record}</span></td>
                        {SUBJECTS.filter(([k]) => report.has[k]).map(([k]) => <td key={k} style={cStyle('center')}><Letter g={c.subjects[k]?.letter} size={17} /></td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1fr 1fr', gap: '20px', marginBottom: '56px' }}>
              {report.cards.map(c => (
                <div key={c.teamId} id={`card-${c.teamId}`} style={{ background: cardBg, border: `1px solid ${border}` }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 18px', borderBottom: `1px solid ${border}` }}>
                    <div style={{ textAlign: 'center', minWidth: '56px' }}>
                      <Letter g={c.letter} size={40} />
                      <div style={{ fontSize: '10px', color: muted, marginTop: '4px', letterSpacing: '0.1em' }}>GPA {c.gpa != null ? c.gpa.toFixed(2) : '—'}</div>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '22px' }}>{c.manager}</div>
                      <div style={{ fontSize: '12px', color: muted }}>{c.teamName ? `${c.teamName} · ` : ''}{c.record}</div>
                    </div>
                  </div>
                  {SUBJECTS.map(([k, l]) => {
                    const s = c.subjects[k]
                    if (!s && !report.has[k]) return null
                    return (
                      <div key={k} style={{ display: 'flex', gap: '14px', padding: '12px 18px', borderBottom: `1px solid ${border}` }}>
                        <div style={{ minWidth: '34px', textAlign: 'center', paddingTop: '2px' }}><Letter g={s?.letter} size={22} /></div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: '10px', letterSpacing: '0.18em', textTransform: 'uppercase', color: muted, marginBottom: '3px' }}>{l}{s?.provisional ? ' · so far' : ''}</div>
                          <div style={{ fontSize: '13px', marginBottom: '3px' }}>{s ? s.headline : 'Nothing on file'}</div>
                          {s?.lines.map((line, j) => <div key={j} style={{ fontSize: '11px', color: muted, lineHeight: 1.6 }}>{line}</div>)}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>

            {graded && (
            <>
            <div style={{ marginBottom: '56px' }}>
              <Label>Waivers &amp; Trades</Label>
              <p style={{ color: muted, fontSize: '12px', margin: '-4px 0 16px', maxWidth: '760px', lineHeight: 1.7 }}>
                Each move is graded against the alternative on your own roster, per game. A started pickup earns his points over the best
                bench player who could have filled that slot; a benched one still earns what he&rsquo;d have added over your worst starter
                at a slot he could fill. A trade compares that value for what each side got. A drop costs you only if the player&rsquo;s PPG
                after the drop beat the starter he&rsquo;d have replaced. Net = pickup value + trade margin − drop regret.
              </p>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: `1px solid ${border}` }}>
                  <thead>
                    <tr style={{ background: cardBg }}>
                      <th style={hStyle('center')} {...cardTable.thSort('z', 'Grade')} />
                      <th style={hStyle()} {...cardTable.thSort('manager', 'Manager')} />
                      <th style={hStyle('right')} {...cardTable.thSort('net', 'Net')} />
                      <th style={hStyle('right')} {...cardTable.thSort('pickupValue', 'Pickup Value')} />
                      <th style={hStyle('right')} {...cardTable.thSort('pickupVpg', 'Value / Game')} />
                      <th style={hStyle('right')} {...cardTable.thSort('tradeNet', 'Trade +/−')} />
                      <th style={hStyle('right')} {...cardTable.thSort('regret', 'Drop Regret')} />
                      <th style={hStyle('right')} {...cardTable.thSort('adds', 'Adds')} />
                      <th style={hStyle('right')} {...cardTable.thSort('faab', 'FAAB $')} />
                      <th style={hStyle('right')} {...cardTable.thSort('perDollar', 'Value / $')} />
                      {!effectiveMobile && <th style={{ ...hStyle(), cursor: 'default' }}>Best Pickup</th>}
                      {!effectiveMobile && <th style={{ ...hStyle(), cursor: 'default' }}>Costliest Drop</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {cardTable.rows.map((c, i) => (
                      <tr key={c.teamId} style={{ background: i % 2 ? rowAlt : 'transparent' }}>
                        <td style={{ ...cStyle('center'), fontFamily: "'Playfair Display', serif", fontSize: '20px', fontWeight: 700, color: gradeColor(c.grade) }}>{c.grade}</td>
                        <td style={{ ...cStyle(), fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>{c.manager}</td>
                        <td style={{ ...cStyle('right'), fontWeight: 600, color: c.net >= 0 ? green : red }}>{signed(c.net)}</td>
                        <td style={cStyle('right')}>{signed(c.pickupValue)}</td>
                        <td style={cStyle('right')}>{c.pickupVpg != null ? signed(c.pickupVpg) : '—'}</td>
                        <td style={{ ...cStyle('right'), color: c.tradeNet > 0 ? green : c.tradeNet < 0 ? red : muted }}>{c.trades ? signed(c.tradeNet) : '—'}</td>
                        <td style={{ ...cStyle('right'), color: c.regret > 0 ? red : muted }}>{c.regret ? f1(c.regret) : '—'}</td>
                        <td style={cStyle('right')}>{c.adds}</td>
                        <td style={cStyle('right')}>${c.faab}</td>
                        <td style={cStyle('right')}>{c.perDollar != null ? signed(c.perDollar) : '—'}</td>
                        {!effectiveMobile && <td style={{ ...cStyle(), fontSize: '12px' }}>{c.best ? `${c.best.player} (${signed(c.best.value)})` : '—'}</td>}
                        {!effectiveMobile && <td style={{ ...cStyle(), fontSize: '12px', color: muted }}>{c.worstDrop?.regret ? `${c.worstDrop.player} (−${f1(c.worstDrop.regret)})` : '—'}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p style={{ fontSize: '11px', color: muted, marginTop: '10px' }}>Value / $ counts only pickups that cost FAAB. Free-agent and $0 adds still count toward pickup value.</p>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '1fr 1fr', gap: '40px', marginBottom: '56px' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
                  <Label>Best Pickups</Label>
                  <div style={{ display: 'flex', gap: '4px', marginBottom: '16px' }}>
                    {[['vpg', 'Per Game'], ['total', 'Total']].map(([k, l]) => (
                      <button key={k} onClick={() => setPickSort(k)} style={{ padding: '3px 10px', fontSize: '10px', cursor: 'pointer', background: pickSort === k ? text : 'none', color: pickSort === k ? bg : muted, border: `1px solid ${pickSort === k ? text : border}`, fontFamily: "'Inter', sans-serif" }}>{l}</button>
                    ))}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', background: border }}>
                  {pickList.map((p, i) => (
                    <div key={p.id} style={{ background: cardBg, padding: '10px 14px', display: 'flex', gap: '12px', alignItems: 'center' }}>
                      <span style={{ fontSize: '12px', color: muted, minWidth: '20px' }}>{i + 1}</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>{p.player} <span style={{ fontSize: '11px', color: muted, fontFamily: "'Inter', sans-serif" }}>{p.pos}</span></div>
                        <div style={{ fontSize: '11px', color: muted }}>{p.manager} · Wk {p.week} · {p.source || 'Add'}{p.bid ? ` $${p.bid}` : ''} · {p.starts}/{p.games} started</div>
                      </div>
                      <span style={{ fontWeight: 600, color: (pickSort === 'vpg' ? p.vpg : p.value) >= 0 ? green : red }}>{pickSort === 'vpg' ? `${signed(p.vpg)}/g` : signed(p.value)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <Label>Costliest Drops</Label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', background: border }}>
                  {graded.drops.filter(x => x.regret > 0).slice(0, 15).map((x, i) => (
                    <div key={x.id} style={{ background: cardBg, padding: '10px 14px', display: 'flex', gap: '12px', alignItems: 'center' }}>
                      <span style={{ fontSize: '12px', color: muted, minWidth: '20px' }}>{i + 1}</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>{x.player} <span style={{ fontSize: '11px', color: muted, fontFamily: "'Inter', sans-serif" }}>{x.pos}</span></div>
                        <div style={{ fontSize: '11px', color: muted }}>Dropped by {x.manager} · Wk {x.week}{x.toManager ? ` · now ${x.toManager}'s` : ''}</div>
                        <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>
                          {f1(x.hisPpg)} PPG vs {f1(x.basePpg)} from {x.over ? `${x.over}'s slot` : 'the starter he’d replace'} over {x.games} games
                        </div>
                      </div>
                      <span style={{ fontWeight: 600, color: red }}>{f1(x.regret)}</span>
                    </div>
                  ))}
                  {!graded.drops.some(x => x.regret > 0) && <div style={{ background: cardBg, padding: '14px', color: muted, fontSize: '13px' }}>No dropped player has out-averaged the starter he&rsquo;d have replaced.</div>}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: '40px' }}>
              <Label>Trades</Label>
              {graded.trades.length === 0 && <p style={{ color: muted, fontSize: '13px' }}>No trades this season.</p>}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {graded.trades.map(t => {
                  const winner = t.sides.length === 2 && t.net !== 0 ? (t.net > 0 ? t.sides[0] : t.sides[1]) : null
                  return (
                    <div key={t.key} style={{ background: cardBg, border: `1px solid ${border}` }}>
                      <div style={{ padding: '10px 14px', borderBottom: `1px solid ${border}`, fontSize: '11px', color: muted, display: 'flex', justifyContent: 'space-between' }}>
                        <span>Week {t.week}</span>
                        {winner && <span style={{ color: green }}>{winner.manager} +{Math.abs(t.net).toFixed(1)} value</span>}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : `repeat(${t.sides.length}, 1fr)` }}>
                        {t.sides.map(s => (
                          <div key={s.teamId} style={{ padding: '12px 14px' }}>
                            <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '16px', marginBottom: '6px' }}>{s.manager} got</div>
                            {s.got.length ? s.got.map(p => (
                              <div key={p.id} style={{ fontSize: '12px', display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                                <span>{p.player} <span style={{ color: muted }}>{p.pos}</span></span>
                                <span style={{ color: muted }}>{signed(p.value)} over {p.games} games</span>
                              </div>
                            )) : <div style={{ fontSize: '12px', color: muted }}>nothing on file</div>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
            </>
            )}
          </>
        )}
      </div>
    </div>
  )
}

const GPA_OF = l => GPA[l] ?? -1
