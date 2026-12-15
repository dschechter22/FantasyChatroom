// Grades roster moves by what happened after them, from the weekly ownership
// and scoring stored on roster_entries.stats (teamId / started / actual per week).
//
// A pickup earns the points the player scored *in the new team's starting
// lineup* from the week of the move until he left. A trade compares what each
// side's incoming players started for them. A drop is charged with what the
// player went on to start for someone else (regret), never with points.

const startedFor = (stats, teamId, fromWeek, toWeek = Infinity) => {
  let pts = 0, starts = 0, weeks = 0, bench = 0
  Object.entries(stats?.teamId || {}).forEach(([wk, owner]) => {
    const w = Number(wk)
    if (owner !== teamId || w < fromWeek || w >= toWeek) return
    weeks++
    const a = Number(stats.actual?.[wk] ?? 0) || 0
    if (stats.started?.[wk] === true) { pts += a; starts++ } else bench += a
  })
  return { pts, starts, weeks, bench }
}

// moves: roster_moves rows with player_id, from_team_id/to_team_id (or nested), move_type, week, bid, source, txn_key
// entries: roster_entries rows with player_id and stats
// teams: [{ id, manager: { name } }]
export function gradeMoves({ moves, entries, teams }) {
  const statsByPlayer = {}
  entries.forEach(e => {
    const prev = statsByPlayer[e.player_id]
    // one row per player after the merge, but be safe: keep the fullest
    if (!prev || Object.keys(e.stats?.teamId || {}).length > Object.keys(prev.stats?.teamId || {}).length) statsByPlayer[e.player_id] = e
  })
  const mgr = Object.fromEntries(teams.map(t => [t.id, t.manager?.name || t.team_name || '?']))
  const ordered = [...moves].sort((a, b) => (a.week - b.week) || String(a.detected_at).localeCompare(String(b.detected_at)))

  // Points only count until the same player's next add to that team, so a
  // player picked up twice splits his points between the two moves.
  const adds = ordered.filter(m => m.move_type === 'added' || m.move_type === 'moved')
  const nextAddWeek = (m, i) => {
    const later = adds.slice(i + 1).find(o => o.player_id === m.player_id && o.to_team_id === m.to_team_id)
    return later ? later.week : Infinity
  }

  const pickups = []
  const trades = {}
  adds.forEach((m, i) => {
    const e = statsByPlayer[m.player_id]
    const r = startedFor(e?.stats, m.to_team_id, m.week, nextAddWeek(m, i))
    const row = {
      id: m.id, week: m.week, when: m.detected_at, player: m.player?.name || '?', pos: m.player?.position || '',
      teamId: m.to_team_id, manager: mgr[m.to_team_id] || '?', source: m.source || (m.move_type === 'moved' ? 'Trade' : ''),
      bid: m.bid ?? null, ...r, ppw: r.starts ? r.pts / r.starts : 0,
    }
    if (m.move_type === 'moved') {
      const key = m.txn_key || `${m.week}|${[m.from_team_id, m.to_team_id].sort().join('|')}`
      const t = (trades[key] ||= { key, week: m.week, when: m.detected_at, sides: {} })
      const side = (t.sides[m.to_team_id] ||= { teamId: m.to_team_id, manager: row.manager, got: [], pts: 0 })
      side.got.push(row); side.pts += r.pts
      // the other team appears as a side even if it only gave players away
      if (m.from_team_id) t.sides[m.from_team_id] ||= { teamId: m.from_team_id, manager: mgr[m.from_team_id] || '?', got: [], pts: 0 }
    } else pickups.push(row)
  })

  const drops = ordered.filter(m => m.move_type === 'dropped' && m.from_team_id).map(m => {
    const e = statsByPlayer[m.player_id]
    let pts = 0, starts = 0, to = null
    Object.entries(e?.stats?.teamId || {}).forEach(([wk, owner]) => {
      const w = Number(wk)
      if (w < m.week || owner === m.from_team_id || e.stats.started?.[wk] !== true) return
      pts += Number(e.stats.actual?.[wk] ?? 0) || 0; starts++; to = owner
    })
    return { id: m.id, week: m.week, player: m.player?.name || '?', pos: m.player?.position || '', manager: mgr[m.from_team_id] || '?', teamId: m.from_team_id, regret: pts, starts, toManager: to ? mgr[to] : null }
  })

  const tradeList = Object.values(trades).map(t => {
    const sides = Object.values(t.sides)
    return { ...t, sides, net: sides.length === 2 ? sides[0].pts - sides[1].pts : 0 }
  }).sort((a, b) => a.week - b.week)

  // Manager report cards
  const cards = {}
  teams.forEach(t => { cards[t.id] = { teamId: t.id, manager: mgr[t.id], adds: 0, faab: 0, pickupPts: 0, paidPts: 0, tradeNet: 0, trades: 0, regret: 0, best: null, worstDrop: null } })
  pickups.forEach(p => {
    const c = cards[p.teamId]; if (!c) return
    c.adds++; c.faab += p.bid || 0; c.pickupPts += p.pts
    if (p.bid > 0) c.paidPts += p.pts
    if (!c.best || p.pts > c.best.pts) c.best = p
  })
  tradeList.forEach(t => {
    if (t.sides.length !== 2) return
    const [a, b] = t.sides
    if (cards[a.teamId]) { cards[a.teamId].tradeNet += a.pts - b.pts; cards[a.teamId].trades++ }
    if (cards[b.teamId]) { cards[b.teamId].tradeNet += b.pts - a.pts; cards[b.teamId].trades++ }
  })
  drops.forEach(dr => {
    const c = cards[dr.teamId]; if (!c) return
    c.regret += dr.regret
    if (!c.worstDrop || dr.regret > c.worstDrop.regret) c.worstDrop = dr
  })
  const list = Object.values(cards).map(c => ({
    ...c, net: c.pickupPts + c.tradeNet - c.regret,
    ptsPerDollar: c.faab > 0 ? c.paidPts / c.faab : null,
  })).sort((a, b) => b.net - a.net)
  // Letter grades on the curve: the league's spread of net points
  const nets = list.map(c => c.net)
  const mean = nets.reduce((s, v) => s + v, 0) / (nets.length || 1)
  const sd = Math.sqrt(nets.reduce((s, v) => s + (v - mean) ** 2, 0) / (nets.length || 1)) || 1
  const letter = z => (z >= 1.2 ? 'A+' : z >= 0.7 ? 'A' : z >= 0.3 ? 'B+' : z >= -0.1 ? 'B' : z >= -0.5 ? 'C+' : z >= -0.9 ? 'C' : z >= -1.3 ? 'D' : 'F')
  list.forEach(c => { c.z = (c.net - mean) / sd; c.grade = letter(c.z) })

  return { cards: list, pickups: pickups.sort((a, b) => b.pts - a.pts), trades: tradeList, drops: drops.sort((a, b) => b.regret - a.regret) }
}
