'use client'
import { useState, useEffect, useMemo } from 'react'
import { supabase, LEAGUE_ID } from '../../lib/supabase'
import { FPTS_STATIC } from '../../lib/fptsStatic'
import Nav from '../../components/Nav'
import { useLayout } from '../../hooks/useLayout'
export const dynamic = 'force-dynamic'

const NEXT_DRAFT = '2027-28'
const POS = ['QB', 'RB', 'WR', 'TE', 'D/ST', 'K']
const SKILL = ['QB', 'RB', 'WR', 'TE']
const POS_COLOR = { QB: '#4285F4', RB: '#34A853', WR: '#FBBC04', TE: '#EA4335', K: '#46BDC6', 'D/ST': '#7BAAF7' }
// same normalizer the Drafts page uses for the points lookup
const normName = s => (s || '').toLowerCase().replace(/['.,-]/g, '').replace(/\b(jr|sr|ii|iii|iv)\b/g, '').replace(/\s+/g, ' ').trim()
const posOf = p => (p === 'DST' || p === 'D/ST' || p === 'DEF' ? 'D/ST' : p)

export default function DraftPrepPage() {
  const { d, effectiveMobile, bg, text, muted, border, cardBg, rowAlt, green, red, gold, accent } = useLayout()
  const [mounted, setMounted] = useState(false)
  const [picks, setPicks] = useState(null)
  const [order, setOrder] = useState([])
  const [span, setSpan] = useState(5)

  useEffect(() => { setMounted(true) }, [])
  useEffect(() => {
    (async () => {
      let all = [], from = 0
      for (;;) {
        const { data } = await supabase.from('draft_picks').select('season, round, overall_pick, pick_in_round, manager_name, position, player_name')
          .eq('league_id', LEAGUE_ID).order('overall_pick').range(from, from + 999)
        if (!data?.length) break
        all = all.concat(data)
        if (data.length < 1000) break
        from += 1000
      }
      setPicks(all.map(p => ({ ...p, season: +p.season, round: +p.round, overall_pick: +p.overall_pick, position: posOf(p.position), fpts: FPTS_STATIC[`${normName(p.player_name)}_${+p.season}`] ?? null })))
      const { data: o } = await supabase.from('draft_order').select('pick_number, manager_name').eq('season', NEXT_DRAFT).order('pick_number')
      setOrder(o || [])
    })()
  }, [])

  const years = useMemo(() => [...new Set((picks || []).map(p => p.season))].sort((a, b) => b - a), [picks])
  const scoped = useMemo(() => {
    if (!picks) return []
    const keep = new Set(years.slice(0, span))
    return picks.filter(p => keep.has(p.season))
  }, [picks, years, span])
  // seasons with full-season points on file (the season in progress has none yet)
  const scored = useMemo(() => {
    const yrs = new Set(scoped.filter(p => p.fpts != null).map(p => p.season))
    return scoped.filter(p => yrs.has(p.season))
  }, [scoped])
  const rounds = useMemo(() => Math.max(0, ...scoped.map(p => p.round)), [scoped])
  const managers = useMemo(() => {
    // managers in the most recent draft, in that draft's order
    const latest = (picks || []).filter(p => p.season === years[0] && p.round === 1).sort((a, b) => a.overall_pick - b.overall_pick)
    return latest.map(p => p.manager_name)
  }, [picks, years])

  // When each position goes: share of each round's picks by position
  const byRound = useMemo(() => Array.from({ length: rounds }, (_, i) => {
    const r = scoped.filter(p => p.round === i + 1)
    const c = Object.fromEntries(POS.map(x => [x, r.filter(p => p.position === x).length / (r.length || 1)]))
    return { round: i + 1, n: r.length, ...c }
  }), [scoped, rounds])

  // Pick value: average season points by round and position (skill positions)
  const value = useMemo(() => Array.from({ length: Math.min(rounds, 16) }, (_, i) => {
    const row = { round: i + 1 }
    SKILL.forEach(x => {
      const v = scored.filter(p => p.round === i + 1 && p.position === x)
      const withPts = v.map(p => p.fpts ?? 0)
      row[x] = v.length ? { avg: withPts.reduce((s, y) => s + y, 0) / v.length, n: v.length } : null
    })
    return row
  }), [scored, rounds])
  const valueMax = useMemo(() => Math.max(1, ...value.flatMap(r => SKILL.map(x => r[x]?.avg || 0))), [value])

  // Each manager's habits
  const tendencies = useMemo(() => managers.map(m => {
    const mine = scoped.filter(p => p.manager_name === m)
    const drafts = [...new Set(mine.map(p => p.season))]
    const firstRound = x => {
      const rs = drafts.map(y => mine.filter(p => p.season === y && p.position === x).reduce((lo, p) => Math.min(lo, p.round), Infinity)).filter(Number.isFinite)
      return rs.length ? rs.reduce((s, v) => s + v, 0) / rs.length : null
    }
    const early = mine.filter(p => p.round <= 3)
    const share = x => (early.length ? early.filter(p => p.position === x).length / early.length : 0)
    const r1 = drafts.sort((a, b) => b - a).map(y => mine.find(p => p.season === y && p.round === 1)).filter(Boolean)
    const counts = {}
    mine.forEach(p => { counts[p.player_name] = (counts[p.player_name] || 0) + 1 })
    const loyal = Object.entries(counts).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 3)
    const skill = scored.filter(p => p.manager_name === m && SKILL.includes(p.position) && p.round <= 8)
    const pts = skill.reduce((s, p) => s + (p.fpts ?? 0), 0) / (skill.length || 1)
    return { m, drafts: drafts.length, qb: firstRound('QB'), te: firstRound('TE'), dst: firstRound('D/ST'), k: firstRound('K'), rb: share('RB'), wr: share('WR'), r1, loyal, pts }
  }), [managers, scoped, scored])
  const byMgr = Object.fromEntries(tendencies.map(t => [t.m, t]))

  if (!mounted) return null
  const Label = ({ children, sub }) => (
    <div style={{ marginBottom: '16px' }}>
      <p style={{ fontSize: '11px', letterSpacing: '0.25em', textTransform: 'uppercase', color: text, margin: 0, borderLeft: `3px solid ${accent}`, paddingLeft: '10px' }}>{children}</p>
      {sub && <p style={{ fontSize: '12px', color: muted, margin: '8px 0 0', maxWidth: '780px', lineHeight: 1.6 }}>{sub}</p>}
    </div>
  )
  const hStyle = (align = 'left') => ({ padding: '8px 10px', fontSize: '10px', letterSpacing: '0.12em', textTransform: 'uppercase', color: muted, textAlign: align, borderBottom: `1px solid ${border}`, fontWeight: 500, whiteSpace: 'nowrap' })
  const cStyle = (align = 'left') => ({ padding: '9px 10px', fontSize: '12px', textAlign: align, borderBottom: `1px solid ${border}`, color: text, whiteSpace: 'nowrap' })
  const rd = v => (v == null ? '—' : `Rd ${v.toFixed(1)}`)
  const heat = (c, a) => `${c}${Math.round(Math.min(1, a) * 220).toString(16).padStart(2, '0')}`

  return (
    <div style={{ background: bg, minHeight: '100vh', color: text, fontFamily: "'Inter', sans-serif" }}>
      <Nav />
      <div style={{ maxWidth: '1300px', margin: '0 auto', padding: effectiveMobile ? '90px 16px 60px' : '120px 24px 80px' }}>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? '36px' : 'clamp(40px, 6vw, 72px)', fontWeight: 400, letterSpacing: '-0.02em', marginBottom: '8px' }}>
          Draft Prep · {NEXT_DRAFT}
        </h1>
        <p style={{ color: muted, fontSize: '13px', marginBottom: '24px', maxWidth: '760px', lineHeight: 1.7 }}>
          How this league actually drafts: when each position goes, where the points have come from, and what every manager tends
          to do with their picks. Points are each player&rsquo;s full-season half-PPR total for the year he was drafted.
        </p>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '40px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginRight: '6px' }}>Drafts</span>
          {[3, 5, 99].map(n => (
            <button key={n} onClick={() => setSpan(n)} style={{ padding: '4px 12px', fontSize: '11px', cursor: 'pointer', background: span === n ? text : 'none', color: span === n ? bg : muted, border: `1px solid ${span === n ? text : border}`, fontFamily: "'Inter', sans-serif" }}>
              {n === 99 ? 'All' : `Last ${n}`}
            </button>
          ))}
        </div>

        {!picks && <p style={{ color: muted }}>Loading…</p>}

        {picks && (
          <>
            {/* Draft order with each manager's habits */}
            <div style={{ marginBottom: '56px' }}>
              <Label sub={order.length ? `Who picks where, and what each of them tends to do.` : `The ${NEXT_DRAFT} order isn't set yet; this shows managers in last year's order until it is.`}>
                {order.length ? `${NEXT_DRAFT} Draft Order` : 'The Field'}
              </Label>
              <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1px', background: border }}>
                {(order.length ? order.map(o => [o.pick_number, o.manager_name]) : managers.map((m, i) => [i + 1, m])).map(([n, m]) => {
                  const t = byMgr[m]
                  return (
                    <div key={n} style={{ background: cardBg, padding: '14px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '8px' }}>
                        <span style={{ fontFamily: "'Playfair Display', serif", fontSize: '22px', color: gold }}>{n}</span>
                        <span style={{ fontFamily: "'Playfair Display', serif", fontSize: '18px' }}>{m}</span>
                      </div>
                      {t ? (
                        <div style={{ fontSize: '12px', color: muted, lineHeight: 1.7 }}>
                          <div>Round 1: {t.r1.map(p => <span key={p.season} style={{ color: POS_COLOR[p.position] || text, marginRight: '6px' }} title={`${p.season}: ${p.player_name}`}>{p.position}</span>)}</div>
                          <div>First QB {rd(t.qb)} · First TE {rd(t.te)}</div>
                          <div>Rounds 1–3: RB {Math.round(t.rb * 100)}% · WR {Math.round(t.wr * 100)}%</div>
                          {t.loyal.length > 0 && <div>Keeps coming back to: {t.loyal.map(([p, c]) => `${p} (${c}×)`).join(', ')}</div>}
                        </div>
                      ) : <div style={{ fontSize: '12px', color: muted }}>No draft history.</div>}
                    </div>
                  )
                })}
              </div>
            </div>

            {/* When positions go */}
            <div style={{ marginBottom: '56px' }}>
              <Label sub="Share of each round's picks by position. The darker the cell, the more that position goes in that round.">When Each Position Goes</Label>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead><tr style={{ background: cardBg }}><th style={hStyle()}>Round</th>{POS.map(x => <th key={x} style={hStyle('center')}>{x}</th>)}</tr></thead>
                  <tbody>
                    {byRound.map(r => (
                      <tr key={r.round}>
                        <td style={{ ...cStyle(), color: muted }}>{r.round}</td>
                        {POS.map(x => (
                          <td key={x} style={{ ...cStyle('center'), background: r[x] > 0 ? heat(POS_COLOR[x], r[x] * 1.6) : 'transparent', fontWeight: r[x] >= 0.3 ? 600 : 400 }}>
                            {r[x] > 0 ? `${Math.round(r[x] * 100)}%` : ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Value by round */}
            <div style={{ marginBottom: '56px' }}>
              <Label sub="Average season points of the players taken in each round, by position (a bust counts as 0). Where a round's later positions out-score its early ones, that's where to wait.">Points by Round</Label>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead><tr style={{ background: cardBg }}><th style={hStyle()}>Round</th>{SKILL.map(x => <th key={x} style={hStyle('right')}>{x}</th>)}</tr></thead>
                  <tbody>
                    {value.map((r, i) => (
                      <tr key={r.round} style={{ background: i % 2 ? rowAlt : 'transparent' }}>
                        <td style={{ ...cStyle(), color: muted }}>{r.round}</td>
                        {SKILL.map(x => {
                          const c = r[x]
                          const best = c && SKILL.every(y => !r[y] || r[y].avg <= c.avg)
                          return (
                            <td key={x} style={{ ...cStyle('right') }}>
                              {c ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'flex-end' }}>
                                  <div style={{ width: '60px', height: '6px', background: d ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)' }}>
                                    <div style={{ width: `${(c.avg / valueMax) * 100}%`, height: '100%', background: POS_COLOR[x] }} />
                                  </div>
                                  <span style={{ minWidth: '44px', fontWeight: best ? 700 : 400, color: best ? green : text }}>{c.avg.toFixed(0)}</span>
                                  <span style={{ fontSize: '10px', color: muted, minWidth: '22px' }}>n={c.n}</span>
                                </div>
                              ) : '—'}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Manager tendencies table */}
            <div style={{ marginBottom: '40px' }}>
              <Label sub="Average round each manager takes their first player at each position, early-round lean, and the average season points of their first eight rounds of skill picks.">Manager Tendencies</Label>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', width: '100%', borderTop: `1px solid ${border}` }}>
                  <thead>
                    <tr style={{ background: cardBg }}>
                      <th style={hStyle()}>Manager</th><th style={hStyle('right')}>Drafts</th>
                      <th style={hStyle('right')}>1st QB</th><th style={hStyle('right')}>1st TE</th><th style={hStyle('right')}>1st D/ST</th><th style={hStyle('right')}>1st K</th>
                      <th style={hStyle('right')}>Rd 1–3 RB</th><th style={hStyle('right')}>Rd 1–3 WR</th><th style={hStyle('right')}>Pts / Pick (Rd 1–8)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...tendencies].sort((a, b) => b.pts - a.pts).map((t, i) => (
                      <tr key={t.m} style={{ background: i % 2 ? rowAlt : 'transparent' }}>
                        <td style={{ ...cStyle(), fontFamily: "'Playfair Display', serif", fontSize: '14px' }}>{t.m}</td>
                        <td style={cStyle('right')}>{t.drafts}</td>
                        <td style={cStyle('right')}>{rd(t.qb)}</td><td style={cStyle('right')}>{rd(t.te)}</td>
                        <td style={cStyle('right')}>{rd(t.dst)}</td><td style={cStyle('right')}>{rd(t.k)}</td>
                        <td style={cStyle('right')}>{Math.round(t.rb * 100)}%</td><td style={cStyle('right')}>{Math.round(t.wr * 100)}%</td>
                        <td style={{ ...cStyle('right'), fontWeight: 600 }}>{t.pts.toFixed(0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
