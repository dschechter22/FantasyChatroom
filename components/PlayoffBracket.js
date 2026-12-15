'use client'
// Live playoff bracket for the current-season page: the six-team bracket
// filling in as playoff scores sync, title odds for whoever's left, and the
// consolation games, where the commissioner marks which one is the Mol Bowl
// (ESPN doesn't label it, so the sync can't).

import { useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useLayout } from '../hooks/useLayout'
import { buildRatings, isPlayed } from '../lib/predictions'
import { seedOrder, buildBracket, simulateBracket, ROUND_NAMES } from '../lib/playoffs'

const ADMIN_PIN = '2910'
const pct = p => (p >= 0.995 ? '>99%' : p > 0 && p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`)

// Fantasy weeks run Tuesday to Monday; 2026 Week 1 started Tue Sep 8. A week's
// scores are final once the next Tuesday comes (after Monday night's games).
const SEASON_WEEK1_TUESDAY = { 2026: Date.UTC(2026, 8, 8, 12) }
const DAY = 86400000
function weekIsFinal(year, week) {
  const start = SEASON_WEEK1_TUESDAY[year]
  return start != null && Date.now() >= start + week * 7 * DAY
}

export default function PlayoffBracket({ year, teams, regMatchups, poGames, regWeeks, onMolBowl }) {
  const { d, effectiveMobile, text, muted, border, cardBg, green, red, gold, accent } = useLayout()
  const [admin, setAdmin] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState('')

  const data = useMemo(() => {
    const played = regMatchups.filter(isPlayed).map(m => m.week)
    if (!teams.length || !played.length || Math.max(...played) < regWeeks) return null
    const { rows, byId } = buildRatings({ teams, matchups: regMatchups, throughWeek: regWeeks })
    const seeds = seedOrder(rows)
    const bracketRows = poGames.filter(m => !m.is_consolation && !m.is_mol_bowl)
    // a week is decided once its Monday has passed, or a later round has started
    const laterStarted = w => bracketRows.some(m => m.week > w && isPlayed(m))
    let throughWeek = regWeeks
    for (let w = regWeeks + 1; w <= regWeeks + 3; w++) if (weekIsFinal(year, w) || laterStarted(w)) throughWeek = w
    const bracket = buildBracket({ seeds, poGames, firstWeek: regWeeks + 1, year, throughWeek })
    const odds = simulateBracket({ bracket, ratingsById: byId, sims: 10000 })
    return { byId, bracket, odds, throughWeek }
  }, [teams, regMatchups, poGames, regWeeks, year])

  if (!data) return null
  const { byId, bracket, odds, throughWeek } = data
  const nameOf = id => byId[id]?.name || 'TBD'
  const champ = bracket.games.find(g => g.round === 2)?.winnerId

  const scoreOf = (g, id) => {
    if (!g.row || !id || !isPlayed(g.row)) return null
    return g.row.home_team?.id === id ? g.row.home_score : g.row.away_team?.id === id ? g.row.away_score : null
  }
  const sideLabel = (g, side) => {
    const id = g[side + 'Id']
    if (id) return { id, name: nameOf(id), seed: bracket.seedOf[id] }
    const src = bracket.games[g[side + 'From']]
    return { id: null, name: src ? `${src.aId ? nameOf(src.aId) : 'TBD'} / ${src.bId ? nameOf(src.bId) : 'TBD'}` : 'TBD', seed: null }
  }

  const Side = ({ g, side }) => {
    const s = sideLabel(g, side)
    const sc = scoreOf(g, s.id)
    const won = g.winnerId && g.winnerId === s.id
    const lost = g.winnerId && s.id && g.winnerId !== s.id
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px', opacity: lost ? 0.45 : 1 }}>
        <span style={{ fontSize: '10px', color: muted, minWidth: '14px' }}>{s.seed || ''}</span>
        <span style={{ flex: 1, fontFamily: s.id ? "'Playfair Display', serif" : "'Inter', sans-serif", fontSize: s.id ? '15px' : '11px', color: s.id ? text : muted, fontWeight: won ? 700 : 400 }}>
          {s.name}{won && g.round === 2 ? ' 🏆' : ''}
        </span>
        {sc != null && <span style={{ fontSize: '13px', fontWeight: won ? 700 : 500, color: won ? green : text }}>{sc.toFixed(2)}</span>}
      </div>
    )
  }

  const Game = ({ g }) => {
    const live = g.row && isPlayed(g.row) && !g.winnerId
    return (
      <div style={{ background: cardBg, border: `1px solid ${g.round === 2 ? gold : border}` }}>
        <Side g={g} side="a" />
        <div style={{ borderTop: `1px solid ${border}` }} />
        <Side g={g} side="b" />
        {live && <div style={{ fontSize: '9px', letterSpacing: '0.15em', textTransform: 'uppercase', color: red, padding: '0 12px 6px' }}>Live</div>}
      </div>
    )
  }

  const Bye = ({ id }) => (
    <div style={{ background: cardBg, border: `1px dashed ${border}`, padding: '9px 12px', display: 'flex', gap: '8px', alignItems: 'center' }}>
      <span style={{ fontSize: '10px', color: muted, minWidth: '14px' }}>{bracket.seedOf[id]}</span>
      <span style={{ flex: 1, fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>{nameOf(id)}</span>
      <span style={{ fontSize: '10px', letterSpacing: '0.12em', textTransform: 'uppercase', color: muted }}>Bye</span>
    </div>
  )

  const rounds = [0, 1, 2].map(r => bracket.games.filter(g => g.round === r))
  const field = Object.entries(odds)
    .map(([id, o]) => ({ id, name: nameOf(id), seed: bracket.seedOf[id], ...o }))
    .filter(f => f.title > 0 || f.final > 0)
    .sort((a, b) => b.title - a.title || a.seed - b.seed)

  const consolation = [...bracket.consolation].sort((a, b) => a.week - b.week)
  const toggleMol = async m => {
    setBusy(m.id); setMsg('')
    const next = !m.is_mol_bowl
    const { error } = await supabase.from('matchups').update({ is_mol_bowl: next }).eq('id', m.id)
    setBusy(null)
    if (error) { setMsg(`Couldn't save: ${error.message}`); return }
    onMolBowl?.(m.id, next)
    setMsg(next ? 'Marked as the Mol Bowl.' : 'Mol Bowl mark removed.')
  }

  const col = { display: 'flex', flexDirection: 'column', gap: '14px', justifyContent: 'space-around' }
  const colHead = (r, w) => (
    <div style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '6px' }}>
      {ROUND_NAMES[r]} · Wk {w}
    </div>
  )

  return (
    <div>
      {champ && (
        <div style={{ background: cardBg, borderTop: `2px solid ${gold}`, padding: '18px 20px', marginBottom: '20px' }}>
          <div style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '6px' }}>{year} Champion</div>
          <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '28px' }}>🏆 {nameOf(champ)}</div>
        </div>
      )}

      <div style={{ overflowX: 'auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : 'repeat(3, minmax(220px, 1fr))', gap: effectiveMobile ? '20px' : '28px', minWidth: effectiveMobile ? 0 : '700px' }}>
          <div style={col}>
            <div>{colHead(0, bracket.weeks[0])}</div>
            {bracket.byes.map(id => <Bye key={id} id={id} />)}
            {rounds[0].map(g => <Game key={g.slot} g={g} />)}
          </div>
          <div style={col}>
            <div>{colHead(1, bracket.weeks[1])}</div>
            {rounds[1].map(g => <Game key={g.slot} g={g} />)}
          </div>
          <div style={col}>
            <div>{colHead(2, bracket.weeks[2])}</div>
            {rounds[2].map(g => <Game key={g.slot} g={g} />)}
          </div>
        </div>
      </div>

      {!champ && field.length > 0 && (
        <div style={{ marginTop: '24px' }}>
          <div style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginBottom: '10px' }}>Title odds</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1px', background: border }}>
            {field.map(f => (
              <div key={f.id} style={{ background: cardBg, padding: '10px 14px', flex: effectiveMobile ? '1 1 45%' : '1 1 0' }}>
                <div style={{ fontSize: '10px', color: muted }}>#{f.seed}</div>
                <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>{f.name}</div>
                <div style={{ fontSize: '17px', fontWeight: 600, color: gold }}>{pct(f.title)}</div>
                <div style={{ fontSize: '10px', color: muted }}>Final {pct(f.final)}</div>
              </div>
            ))}
          </div>
          <p style={{ fontSize: '11px', color: muted, marginTop: '8px' }}>
            The rest of the bracket played out 10,000 times from regular-season form. No reseeding: the 1 seed meets the 4/5 winner, the 2 seed the 3/6 winner.
            {throughWeek < regWeeks + 3 && ' A round counts as decided once its Monday night is over.'}
          </p>
        </div>
      )}

      {consolation.length > 0 && (
        <div style={{ marginTop: '28px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '10px', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted }}>Consolation</div>
            {!admin && (
              <button onClick={() => setPinOpen(o => !o)} style={{ background: 'none', border: 'none', color: muted, fontSize: '11px', cursor: 'pointer', textDecoration: 'underline', fontFamily: "'Inter', sans-serif" }}>
                Commissioner: mark the Mol Bowl
              </button>
            )}
          </div>
          {pinOpen && !admin && (
            <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
              <input type="password" placeholder="Admin PIN" value={pin} onChange={e => setPin(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { if (pin === ADMIN_PIN) { setAdmin(true); setPinOpen(false); setPin('') } else setMsg('Wrong PIN') } }}
                style={{ background: 'transparent', border: `1px solid ${border}`, color: text, padding: '6px 10px', fontSize: '12px', width: '140px' }} />
              <button onClick={() => { if (pin === ADMIN_PIN) { setAdmin(true); setPinOpen(false); setPin(''); setMsg('') } else setMsg('Wrong PIN') }}
                style={{ background: 'none', border: `1px solid ${accent}`, color: accent, padding: '6px 12px', fontSize: '11px', cursor: 'pointer' }}>Unlock</button>
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', background: border }}>
            {consolation.map(m => {
              const h = m.home_team?.id, a = m.away_team?.id
              const played = isPlayed(m)
              return (
                <div key={m.id} style={{ background: cardBg, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '11px', color: muted, minWidth: '44px' }}>Wk {m.week}</span>
                  <span style={{ flex: 1, fontFamily: "'Playfair Display', serif", fontSize: '15px' }}>
                    {nameOf(h)} {played && <span style={{ fontFamily: "'Inter', sans-serif", fontSize: '12px', color: muted }}>{m.home_score.toFixed(2)}</span>}
                    <span style={{ fontFamily: "'Inter', sans-serif", fontSize: '11px', color: muted }}> vs </span>
                    {nameOf(a)} {played && <span style={{ fontFamily: "'Inter', sans-serif", fontSize: '12px', color: muted }}>{m.away_score.toFixed(2)}</span>}
                  </span>
                  {m.is_mol_bowl && <span style={{ fontSize: '10px', letterSpacing: '0.15em', textTransform: 'uppercase', color: red, fontWeight: 600 }}>Mol Bowl</span>}
                  {admin && (
                    <button disabled={busy === m.id} onClick={() => toggleMol(m)} style={{ background: 'none', border: `1px solid ${m.is_mol_bowl ? border : red}`, color: m.is_mol_bowl ? muted : red, padding: '4px 10px', fontSize: '10px', letterSpacing: '0.1em', textTransform: 'uppercase', cursor: 'pointer' }}>
                      {busy === m.id ? 'Saving…' : m.is_mol_bowl ? 'Unmark' : 'Mark Mol Bowl'}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          {msg && <p style={{ fontSize: '11px', color: msg.startsWith('Couldn') || msg === 'Wrong PIN' ? red : green, marginTop: '8px' }}>{msg}</p>}
        </div>
      )}
    </div>
  )
}
