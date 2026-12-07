// Playoff and bye clinch math for the current regular season.
//
// Every possible set of results for the remaining games is played out, seeded by
// lib/tiebreak.js (wins, head-to-head, points for). A team has clinched only if
// it makes the cut in all of them whatever anyone scores. Where a spot comes
// down to points for, the scenario names who the team has to finish ahead of,
// and by how much that team can or can't be outscored.

import { orderBySeed, h2hFromMatchups } from './tiebreak'

export const PLAYOFF_SPOTS = 6
export const BYE_SPOTS = 2
// 3 weeks = 32,768 outcomes. Earlier than that only the simple win count is used.
const MAX_ENUM_WEEKS = 3

/**
 * teams:    [{ id, wins, losses, ties, pf }]
 * schedule: [{ week, homeId, awayId }]  full regular season
 * matchups: played games, for head-to-head
 */
export function clinchPicture({ teams, schedule, matchups }) {
  const n = teams.length
  if (!n || !schedule.length) return null

  const played = Math.max(...teams.map(t => (t.wins || 0) + (t.losses || 0) + (t.ties || 0)))
  if (!played) return null

  const idx = new Map(teams.map((t, i) => [t.id, i]))
  const games = schedule
    .filter(g => g.week > played && idx.has(g.homeId) && idx.has(g.awayId))
    .sort((a, b) => a.week - b.week)
    .map(g => ({ week: g.week, a: idx.get(g.homeId), b: idx.get(g.awayId) }))
  const weeksLeft = new Set(games.map(g => g.week)).size
  const nextWeek = games.length ? games[0].week : null
  const nextGames = games.filter(g => g.week === nextWeek)

  const wins = teams.map(t => t.wins || 0)
  const h2h = new Int16Array(n * n)
  const record = h2hFromMatchups(matchups.filter(m => m.week <= played))
  teams.forEach((t, i) => {
    Object.entries(record[t.id] || {}).forEach(([opp, w]) => {
      if (idx.has(opp)) h2h[i * n + idx.get(opp)] = w
      else if (idx.has(Number(opp))) h2h[i * n + idx.get(Number(opp))] = w
    })
  })

  const targets = { berth: PLAYOFF_SPOTS, bye: BYE_SPOTS }
  const everyTime = { berth: Array(n).fill(true), bye: Array(n).fill(true) }
  const sometimes = { berth: Array(n).fill(false), bye: Array(n).fill(false) }
  // needs[key][i][mask]: the distinct points-for requirements seen across every
  // way the season can finish after next week's results `mask`. A requirement is
  // a list of alternatives, each a bitmask of teams i must finish ahead of on
  // points for. [0] = in regardless; [] = no points-for finish guarantees it.
  const combos = 1 << nextGames.length
  const needs = {}
  Object.keys(targets).forEach(k => {
    needs[k] = teams.map(() => Array.from({ length: combos }, () => new Map()))
  })
  const canEnumerate = weeksLeft <= MAX_ENUM_WEEKS

  const note = (key, i, nextMask, need, possible) => {
    if (!(need.length === 1 && need[0] === 0)) {
      everyTime[key][i] = false
      needs[key][i][nextMask].set(need.join(','), need)
    }
    if (possible) sometimes[key][i] = true
  }
  const settled = (i, seed) => {
    Object.entries(targets).forEach(([k, spots]) => note(k, i, 0, seed <= spots ? ALWAYS : NEVER, seed <= spots))
  }
  const cache = new Map()

  if (!games.length) {
    // season over: the real order, points for included
    const order = orderBySeed(n, wins, teams.map(t => t.pf || 0), h2h)
    order.forEach((i, seed) => settled(i, seed + 1))
  } else if (canEnumerate) {
    const total = 2 ** games.length
    const w = wins.slice()
    const m = h2h.slice()
    const apply = (mask, delta) => {
      games.forEach((g, bit) => {
        const [winner, loser] = (mask >> bit) & 1 ? [g.b, g.a] : [g.a, g.b]
        w[winner] += delta
        m[winner * n + loser] += delta
      })
    }
    for (let mask = 0; mask < total; mask++) {
      apply(mask, 1)
      const nextMask = mask & (combos - 1)
      for (let i = 0; i < n; i++) {
        let above = 0
        const group = []
        for (let j = 0; j < n; j++) {
          if (w[j] > w[i]) above++
          else if (w[j] === w[i]) group.push(j)
        }
        for (const k in targets) {
          const seats = targets[k] - above
          if (seats <= 0) note(k, i, nextMask, NEVER, false)
          else if (seats >= group.length) note(k, i, nextMask, ALWAYS, true)
          else {
            const t = tieNeed(i, group, seats, m, n, cache)
            note(k, i, nextMask, t.need, t.possible)
          }
        }
      }
      apply(mask, -1)
    }
  } else {
    const left = Array(n).fill(0)
    games.forEach(g => { left[g.a]++; left[g.b]++ })
    for (let i = 0; i < n; i++) {
      const couldCatch = wins.filter((x, j) => j !== i && x + left[j] >= wins[i]).length
      const surelyAhead = wins.filter((x, j) => j !== i && x > wins[i] + left[i]).length
      Object.entries(targets).forEach(([k, spots]) => {
        note(k, i, 0, couldCatch < spots ? ALWAYS : NEVER, surelyAhead < spots)
      })
    }
  }

  const byTeam = {}
  teams.forEach((t, i) => {
    const entry = {}
    Object.keys(targets).forEach(k => {
      if (everyTime[k][i]) entry[k] = { status: 'clinched', options: [] }
      else if (!sometimes[k][i]) entry[k] = { status: 'out', options: [] }
      else {
        const options = games.length && canEnumerate
          ? clinchPaths(needs[k][i], nextGames, i).map(({ legs, ahead }) => ({
            results: legs.map(p => ({ teamId: teams[p.team].id, result: p.result, own: p.team === i })),
            // gap > 0: our points-for lead over that team today; < 0: the deficit
            points: teams.map((t, j) => ({ t, j })).filter(({ j }) => ahead & (1 << j))
              .map(({ t }) => ({ teamId: t.id, gap: Math.round(((teams[i].pf || 0) - (t.pf || 0)) * 100) / 100 })),
          }))
          : []
        entry[k] = { status: options.length ? 'canClinch' : 'alive', options }
      }
    })
    entry.mark = entry.bye.status === 'clinched' ? 'z' : entry.berth.status === 'clinched' ? 'y' : null
    byTeam[t.id] = entry
  })

  return { played, weeksLeft, nextWeek, byTeam }
}

const ALWAYS = [0]
const NEVER = []

const bits = x => { let c = 0; for (; x; x &= x - 1) c++; return c }

// Drop any alternative that asks for more than another one does.
function smallest(masks) {
  const sorted = [...new Set(masks)].sort((a, b) => bits(a) - bits(b) || a - b)
  return sorted.filter((m, i) => !sorted.slice(0, i).some(o => (o & m) === o))
}

// Both requirements at once.
const both = (a, b) => smallest(a.flatMap(x => b.map(y => x | y)))

// Team `me` is level on wins with `group` and `seats` of them get in. Try every
// points-for order of the group to find who `me` must finish ahead of.
function tieNeed(me, group, seats, h2h, n, cache) {
  const k = group.length
  let key = `${group.join('.')}|${me}|${seats}|`
  for (const a of group) for (const b of group) key += h2h[a * n + b]
  const hit = cache.get(key)
  if (hit) return hit

  const rivals = group.filter(j => j !== me)
  const pf = Array(n).fill(0)
  const wins = Array(n).fill(0)
  const sub = new Int16Array(n * n)
  group.forEach(a => group.forEach(b => { sub[a * n + b] = h2h[a * n + b] }))
  group.forEach(a => { wins[a] = 1 })

  const failing = new Set() // rivals below `me` in orders where it misses out
  let possible = false
  const order = group.slice()
  const visit = at => {
    if (at === k) {
      order.forEach((team, rank) => { pf[team] = k - rank })
      // everyone outside the group has 0 wins here, so the group sorts first
      const seeded = orderBySeed(n, wins, pf, sub)
      if (seeded.indexOf(me) < seats) possible = true
      else failing.add(order.slice(order.indexOf(me) + 1).reduce((acc, j) => acc | (1 << j), 0))
      return
    }
    for (let x = at; x < k; x++) {
      ;[order[at], order[x]] = [order[x], order[at]]
      visit(at + 1)
      ;[order[at], order[x]] = [order[x], order[at]]
    }
  }
  visit(0)

  const good = []
  for (let pick = 0; pick < 1 << rivals.length; pick++) {
    const mask = rivals.reduce((acc, j, x) => (pick & (1 << x) ? acc | (1 << j) : acc), 0)
    if (![...failing].some(below => (below & mask) === mask)) good.push(mask)
  }
  const out = { need: smallest(good), possible }
  cache.set(key, out)
  return out
}

// Smallest combinations of next-week results (each game required to go one way,
// or not mattering) and points-for finishes that guarantee the clinch.
function clinchPaths(needsByMask, nextGames, me) {
  const n = nextGames.length
  const perMask = needsByMask.map(seen => [...seen.values()].reduce(both, ALWAYS))

  const found = []
  for (let code = 0; code < 3 ** n; code++) {
    const need = Array.from({ length: n }, (_, bit) => {
      const digit = Math.floor(code / 3 ** bit) % 3
      return digit === 0 ? null : digit - 1
    })
    let alts = ALWAYS
    for (let mask = 0; alts.length && mask < (1 << n); mask++) {
      if (need.every((v, bit) => v === null || ((mask >> bit) & 1) === v)) alts = both(alts, perMask[mask])
    }
    // one bit per (game, winner) so subsets are easy to test
    const set = need.reduce((acc, v, bit) => (v === null ? acc : acc | (1 << (bit * 2 + v))), 0)
    alts.forEach(ahead => found.push({ need, set, ahead }))
  }

  const size = f => bits(f.set) + bits(f.ahead)
  found.sort((a, b) => bits(a.ahead) - bits(b.ahead) || size(a) - size(b))
  const kept = []
  found.forEach(f => {
    if (!kept.some(o => (o.set & f.set) === o.set && (o.ahead & f.ahead) === o.ahead)) kept.push(f)
  })

  return kept.map(f => {
    const legs = []
    f.need.forEach((v, bit) => {
      if (v === null) return
      const g = nextGames[bit]
      // 0 = home side (a) won
      const [winner, loser] = v === 0 ? [g.a, g.b] : [g.b, g.a]
      if (winner === me) legs.push({ team: me, result: 'win' })
      else if (loser === me) legs.push({ team: me, result: 'loss' })
      else legs.push({ team: loser, result: 'loss' })
    })
    // own result first
    legs.sort((x, y) => (y.team === me) - (x.team === me))
    return { legs, ahead: f.ahead }
  })
}
