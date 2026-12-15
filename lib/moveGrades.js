// Grades roster moves by what happened after them, from the weekly ownership
// and scoring stored on roster_entries.stats (teamId / started / actual per week).
//
// Everything is measured against the alternative on *your own* roster, per
// game, so a QB's big raw totals don't swamp a TE's:
//
// A pickup (or a player you got in a trade), each game he was yours:
//   started  -> his points minus the best bench player who could have filled
//               that slot (or, with nobody on the bench, the week's replacement
//               level: the lowest-scoring starter at his position league-wide)
//   benched  -> credit for what he'd have scored over your worst starter at a
//               slot he could fill, never a penalty (finding a player counts
//               even if you sat him)
// Value = the sum; value per game ranks the lists.
//
// A drop is charged only if the player would have cracked your lineup, judged
// on PPG so one big week doesn't count: his PPG after the drop against the PPG
// of the starter he'd have replaced, times his games.

const FIXED = { QB: 1, RB: 2, WR: 2, TE: 1, K: 1, 'D/ST': 1 }
const FLEX_OK = new Set(['RB', 'WR', 'TE'])

// The starter a player would have replaced: your lowest-scoring starter at
// his position, or your FLEX starter (the extra RB/WR/TE) if that's lower.
function replaceable(starters, pos) {
  const same = starters.filter(s => s.pos === pos)
  let pool = same
  if (FLEX_OK.has(pos)) {
    const flexPos = ['RB', 'WR', 'TE'].filter(p => starters.filter(s => s.pos === p).length > FIXED[p])
    const flex = starters.filter(s => flexPos.includes(s.pos))
    pool = [...same, ...(flex.length ? [flex.reduce((lo, s) => (s.pts < lo.pts ? s : lo))] : [])]
  }
  return pool.length ? pool.reduce((lo, s) => (s.pts < lo.pts ? s : lo)) : null
}

// Who could have started in a starter's place: same position, and for RB/WR
// any flex-eligible bench player (shuffle through the FLEX).
const canFill = (benchPos, pos) => benchPos === pos || ((pos === 'RB' || pos === 'WR') && FLEX_OK.has(benchPos))

// moves: roster_moves rows with player_id, from_team_id, to_team_id, move_type, week, bid, source, txn_key, player { name, position }
// entries: roster_entries rows with player_id, stats, player { name, position }
// teams: [{ id, manager: { name } }]
export function gradeMoves({ moves, entries, teams }) {
  // rosters[teamId][week] = [{ pid, name, pos, pts, played, started }]
  const rosters = {}
  const leagueStarted = {} // [week][pos] = [pts]
  entries.forEach(e => {
    const s = e.stats || {}
    Object.entries(s.teamId || {}).forEach(([wk, owner]) => {
      const played = s.actual?.[wk] != null
      const p = { pid: e.player_id, name: e.player?.name || '?', pos: e.player?.position || '', pts: Number(s.actual?.[wk] ?? 0) || 0, played, started: s.started?.[wk] === true }
      ;((rosters[owner] ||= {})[wk] ||= []).push(p)
      if (p.started) (((leagueStarted[wk] ||= {})[p.pos]) ||= []).push(p.pts)
    })
  })
  const startersOf = (team, wk) => (rosters[team]?.[wk] || []).filter(p => p.started)
  const replacementLevel = (wk, pos) => {
    const l = leagueStarted[wk]?.[pos]
    return l?.length ? Math.min(...l) : 0
  }

  const statsByPlayer = {}
  entries.forEach(e => {
    const prev = statsByPlayer[e.player_id]
    // one row per player after the merge, but be safe: keep the fullest
    if (!prev || Object.keys(e.stats?.teamId || {}).length > Object.keys(prev.stats?.teamId || {}).length) statsByPlayer[e.player_id] = e
  })
  const mgr = Object.fromEntries(teams.map(t => [t.id, t.manager?.name || t.team_name || '?']))
  const ordered = [...moves].sort((a, b) => (a.week - b.week) || String(a.detected_at).localeCompare(String(b.detected_at)))

  // A player's value to a team from `fromWeek` until `toWeek`.
  const valueFor = (pid, pos, teamId, fromWeek, toWeek) => {
    const stats = statsByPlayer[pid]?.stats
    let value = 0, games = 0, pts = 0, starts = 0, benchCredit = 0
    Object.entries(stats?.teamId || {}).forEach(([wk, owner]) => {
      const w = Number(wk)
      if (owner !== teamId || w < fromWeek || w >= toWeek || stats.actual?.[wk] == null) return
      const a = Number(stats.actual[wk]) || 0
      games++
      if (stats.started?.[wk] === true) {
        starts++; pts += a
        const bench = (rosters[teamId]?.[wk] || []).filter(p => p.pid !== pid && !p.started && p.played && canFill(p.pos, pos))
        const alt = bench.length ? Math.max(...bench.map(p => p.pts)) : replacementLevel(wk, pos)
        value += a - alt
      } else {
        const worst = replaceable(startersOf(teamId, wk), pos)
        const credit = worst ? Math.max(0, a - worst.pts) : 0
        value += credit; benchCredit += credit
      }
    })
    return { value, games, vpg: games ? value / games : 0, pts, starts, benchCredit }
  }

  // Value only counts until the same player's next add to that team, so a
  // player picked up twice splits it between the two moves.
  const adds = ordered.filter(m => m.move_type === 'added' || m.move_type === 'moved')
  const nextAddWeek = (m, i) => {
    const later = adds.slice(i + 1).find(o => o.player_id === m.player_id && o.to_team_id === m.to_team_id)
    return later ? later.week : Infinity
  }

  const pickups = []
  const trades = {}
  adds.forEach((m, i) => {
    const pos = m.player?.position || statsByPlayer[m.player_id]?.player?.position || ''
    const r = valueFor(m.player_id, pos, m.to_team_id, m.week, nextAddWeek(m, i))
    const row = {
      id: m.id, week: m.week, when: m.detected_at, player: m.player?.name || '?', pos,
      teamId: m.to_team_id, manager: mgr[m.to_team_id] || '?', source: m.source || (m.move_type === 'moved' ? 'Trade' : ''),
      bid: m.bid ?? null, ...r,
    }
    if (m.move_type === 'moved') {
      const key = m.txn_key || `${m.week}|${[m.from_team_id, m.to_team_id].sort().join('|')}`
      const t = (trades[key] ||= { key, week: m.week, when: m.detected_at, sides: {} })
      const side = (t.sides[m.to_team_id] ||= { teamId: m.to_team_id, manager: row.manager, got: [], value: 0 })
      side.got.push(row); side.value += r.value
      // the other team appears as a side even if it only gave players away
      if (m.from_team_id) t.sides[m.from_team_id] ||= { teamId: m.from_team_id, manager: mgr[m.from_team_id] || '?', got: [], value: 0 }
    } else pickups.push(row)
  })

  const drops = ordered.filter(m => m.move_type === 'dropped' && m.from_team_id).map(m => {
    const e = statsByPlayer[m.player_id]
    const pos = m.player?.position || e?.player?.position || ''
    // until he's back on the team that dropped him
    const back = adds.find(o => o.player_id === m.player_id && o.to_team_id === m.from_team_id && o.week > m.week)
    let his = 0, base = 0, games = 0, to = null
    const over = {}
    Object.entries(e?.stats?.teamId || {}).forEach(([wk, owner]) => {
      const w = Number(wk)
      if (w < m.week || (back && w >= back.week) || owner === m.from_team_id) return
      const raw = e.stats.actual?.[wk]
      if (raw == null) return // bye: no game
      const worst = replaceable(startersOf(m.from_team_id, wk), pos)
      if (!worst) return
      his += Number(raw) || 0; base += worst.pts; games++; to = owner
      over[worst.name] = (over[worst.name] || 0) + 1
    })
    const hisPpg = games ? his / games : 0, basePpg = games ? base / games : 0
    const regret = Math.max(0, hisPpg - basePpg) * games
    const mostlyOver = Object.entries(over).sort((a, b) => b[1] - a[1])[0]?.[0] || null
    return {
      id: m.id, week: m.week, player: m.player?.name || '?', pos, manager: mgr[m.from_team_id] || '?', teamId: m.from_team_id,
      regret, games, hisPpg, basePpg, over: mostlyOver, toManager: to ? mgr[to] : null,
    }
  })

  const tradeList = Object.values(trades).map(t => {
    const sides = Object.values(t.sides)
    return { ...t, sides, net: sides.length === 2 ? sides[0].value - sides[1].value : 0 }
  }).sort((a, b) => a.week - b.week)

  // Manager report cards
  const cards = {}
  teams.forEach(t => { cards[t.id] = { teamId: t.id, manager: mgr[t.id], adds: 0, faab: 0, pickupValue: 0, pickupGames: 0, paidValue: 0, tradeNet: 0, trades: 0, regret: 0, best: null, worstDrop: null } })
  pickups.forEach(p => {
    const c = cards[p.teamId]; if (!c) return
    c.adds++; c.faab += p.bid || 0; c.pickupValue += p.value; c.pickupGames += p.games
    if (p.bid > 0) c.paidValue += p.value
    if (!c.best || p.value > c.best.value) c.best = p
  })
  tradeList.forEach(t => {
    if (t.sides.length !== 2) return
    const [a, b] = t.sides
    if (cards[a.teamId]) { cards[a.teamId].tradeNet += a.value - b.value; cards[a.teamId].trades++ }
    if (cards[b.teamId]) { cards[b.teamId].tradeNet += b.value - a.value; cards[b.teamId].trades++ }
  })
  drops.forEach(dr => {
    const c = cards[dr.teamId]; if (!c) return
    c.regret += dr.regret
    if (!c.worstDrop || dr.regret > c.worstDrop.regret) c.worstDrop = dr
  })
  const list = Object.values(cards).map(c => ({
    ...c, net: c.pickupValue + c.tradeNet - c.regret,
    pickupVpg: c.pickupGames ? c.pickupValue / c.pickupGames : null,
    perDollar: c.faab > 0 ? c.paidValue / c.faab : null,
  })).sort((a, b) => b.net - a.net)
  // Letter grades on the curve: the league's spread of net value
  const nets = list.map(c => c.net)
  const mean = nets.reduce((s, v) => s + v, 0) / (nets.length || 1)
  const sd = Math.sqrt(nets.reduce((s, v) => s + (v - mean) ** 2, 0) / (nets.length || 1)) || 1
  const letter = z => (z >= 1.2 ? 'A+' : z >= 0.7 ? 'A' : z >= 0.3 ? 'B+' : z >= -0.1 ? 'B' : z >= -0.5 ? 'C+' : z >= -0.9 ? 'C' : z >= -1.3 ? 'D' : 'F')
  list.forEach(c => { c.z = (c.net - mean) / sd; c.grade = letter(c.z) })

  return { cards: list, pickups: pickups.sort((a, b) => b.vpg - a.vpg), trades: tradeList, drops: drops.sort((a, b) => b.regret - a.regret) }
}
