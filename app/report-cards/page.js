'use client'
import { useState, useEffect, useMemo } from 'react'
import { supabase, fetchAll, LEAGUE_ID } from '../../lib/supabase'
import Nav from '../../components/Nav'
import { useLayout } from '../../hooks/useLayout'
import { useSortableTable } from '../../hooks/useSortableTable'
import { gradeMoves } from '../../lib/moveGrades'
export const dynamic = 'force-dynamic'

const SEASON_YEAR = 2026

export default function ReportCardsPage() {
  const { d, effectiveMobile, bg, text, muted, border, cardBg, rowAlt, gold, green, red, accent } = useLayout()
  const [mounted, setMounted] = useState(false)
  const [raw, setRaw] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => { setMounted(true) }, [])
  useEffect(() => {
    (async () => {
      const { data: season } = await supabase.from('seasons').select('id').eq('year', SEASON_YEAR).single()
      if (!season) { setError('No 2026 season on file.'); return }
      const { data: teams } = await supabase.from('teams').select('id, team_name, manager:manager_id(name)').eq('season_id', season.id)
      const ids = (teams || []).map(t => t.id)
      const [{ data: moves, error: mErr }, { data: entries }] = await Promise.all([
        fetchAll(() => supabase.from('roster_moves')
          .select('id, week, move_type, detected_at, txn_key, source, bid, player_id, from_team_id, to_team_id, player:player_id(name, position)')
          .eq('season_id', season.id)),
        fetchAll(() => supabase.from('roster_entries').select('id, player_id, stats, player:player_id(name, position)').in('team_id', ids)),
      ])
      if (mErr) { setError('Could not load roster moves.'); return }
      setRaw({ teams: teams || [], moves: moves || [], entries: entries || [] })
    })()
  }, [])

  const graded = useMemo(() => (raw ? gradeMoves(raw) : null), [raw])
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
  const gradeColor = g => (g.startsWith('A') ? green : g.startsWith('B') ? gold : g.startsWith('C') ? muted : red)
  const f1 = v => v.toFixed(1)
  const signed = v => `${v > 0 ? '+' : ''}${v.toFixed(1)}`

  return (
    <div style={{ background: bg, minHeight: '100vh', color: text, fontFamily: "'Inter', sans-serif" }}>
      <Nav />
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: effectiveMobile ? '90px 16px 60px' : '120px 24px 80px' }}>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? '36px' : 'clamp(40px, 6vw, 72px)', fontWeight: 400, letterSpacing: '-0.02em', marginBottom: '8px' }}>
          Waiver & Trade Report Cards
        </h1>
        <p style={{ color: muted, fontSize: '13px', marginBottom: '40px', maxWidth: '760px', lineHeight: 1.7 }}>
          Every {SEASON_YEAR} move graded against the alternative on your own roster, per game, so a QB&rsquo;s raw totals don&rsquo;t
          bury a TE. When a pickup starts, he earns his points over the best bench player who could have filled that slot. When he
          sits, he still earns what he&rsquo;d have added over your worst starter at a slot he could fill, so finding a player counts
          even if you benched him. Pickups rank by that value per game. A trade compares that value for what each side got. A drop
          only costs you if the player would have started for you, judged on PPG so one big week doesn&rsquo;t count:
          his PPG after the drop against the PPG of the starter he&rsquo;d have replaced (your worst starter at his position, or FLEX
          for RB/WR/TE), times his games. Dropping a backup you&rsquo;d never have started costs nothing.
          Net = pickup value + trade margin − drop regret; grades are on the league curve.
        </p>

        {error && <p style={{ color: muted }}>{error}</p>}
        {!graded && !error && <p style={{ color: muted }}>Loading…</p>}

        {graded && (
          <>
            <div style={{ marginBottom: '56px' }}>
              <Label>Manager Report Cards</Label>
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
                  {!graded.drops.some(x => x.regret > 0) && <div style={{ background: cardBg, padding: '14px', color: muted, fontSize: '13px' }}>No dropped player has out-averaged the starter he&rsquo;d have replaced yet.</div>}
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
      </div>
    </div>
  )
}
