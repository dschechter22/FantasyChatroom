// Playoff and bye clinch math for the current regular season.
//
// Every possible set of results for the remaining games is played out. A team has
// clinched only if it makes the cut in all of them. Seeding follows
// lib/tiebreak.js (wins, then head-to-head among the tied teams, then points
// for). Points for can't be known in advance, so while games remain a tie that
// head-to-head doesn't settle is never counted in a team's favor.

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
  // guaranteed[key][i][mask]: team i is in no matter what happens after next week
  const combos = 1 << nextGames.length
  const guaranteed = {}
  Object.keys(targets).forEach(k => { guaranteed[k] = teams.map(() => Array(combos).fill(true)) })
  const canEnumerate = weeksLeft <= MAX_ENUM_WEEKS

  const note = (i, worst, best, nextMask) => {
    Object.entries(targets).forEach(([k, spots]) => {
      if (worst > spots) {
        everyTime[k][i] = false
        guaranteed[k][i][nextMask] = false
      }
      if (best <= spots) sometimes[k][i] = true
    })
  }

  if (!games.length) {
    // season over: the real order, points for included
    const order = orderBySeed(n, wins, teams.map(t => t.pf || 0), h2h)
    order.forEach((i, seed) => note(i, seed + 1, seed + 1, 0))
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
    const net = Array(n)
    for (let mask = 0; mask < total; mask++) {
      apply(mask, 1)
      for (let i = 0; i < n; i++) {
        let v = 0
        for (let j = 0; j < n; j++) if (j !== i && w[j] === w[i]) v += m[i * n + j] - m[j * n + i]
        net[i] = v
      }
      for (let i = 0; i < n; i++) {
        let ahead = 0
        let level = 0
        for (let j = 0; j < n; j++) {
          if (j === i) continue
          if (w[j] > w[i] || (w[j] === w[i] && net[j] > net[i])) ahead++
          else if (w[j] === w[i] && net[j] === net[i]) level++
        }
        note(i, ahead + level + 1, ahead + 1, mask & (combos - 1))
      }
      apply(mask, -1)
    }
  } else {
    const left = Array(n).fill(0)
    games.forEach(g => { left[g.a]++; left[g.b]++ })
    for (let i = 0; i < n; i++) {
      const couldCatch = wins.filter((x, j) => j !== i && x + left[j] >= wins[i]).length
      const surelyAhead = wins.filter((x, j) => j !== i && x > wins[i] + left[i]).length
      note(i, couldCatch + 1, surelyAhead + 1, 0)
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
          ? minimalPaths(guaranteed[k][i], nextGames, i).map(path => path.map(p => ({
            teamId: teams[p.team].id, result: p.result, own: p.team === i,
          })))
          : []
        entry[k] = { status: options.length ? 'canClinch' : 'alive', options }
      }
    })
    entry.mark = entry.bye.status === 'clinched' ? 'z' : entry.berth.status === 'clinched' ? 'y' : null
    byTeam[t.id] = entry
  })

  return { played, weeksLeft, nextWeek, byTeam }
}

// Smallest sets of next-week results that guarantee the clinch. Each game is
// either required to go one way or doesn't matter.
function minimalPaths(guaranteed, nextGames, me) {
  const n = nextGames.length
  const holds = need => {
    for (let mask = 0; mask < (1 << n); mask++) {
      if (need.every((v, bit) => v === null || ((mask >> bit) & 1) === v) && !guaranteed[mask]) return false
    }
    return true
  }
  const paths = []
  for (let code = 0; code < 3 ** n; code++) {
    const need = Array.from({ length: n }, (_, bit) => {
      const digit = Math.floor(code / 3 ** bit) % 3
      return digit === 0 ? null : digit - 1
    })
    if (!holds(need)) continue
    const minimal = need.every((v, bit) => v === null || !holds(need.map((x, b) => (b === bit ? null : x))))
    if (!minimal) continue
    const path = []
    need.forEach((v, bit) => {
      if (v === null) return
      const g = nextGames[bit]
      // bit 0 = home side (a) won
      const [winner, loser] = v === 0 ? [g.a, g.b] : [g.b, g.a]
      if (winner === me) path.push({ team: me, result: 'win' })
      else if (loser === me) path.push({ team: me, result: 'loss' })
      else path.push({ team: loser, result: 'loss' })
    })
    // own result first
    path.sort((x, y) => (y.team === me) - (x.team === me))
    paths.push(path)
  }
  const ownWins = p => p.some(x => x.team === me && x.result === 'win')
  return paths.sort((a, b) => a.length - b.length || ownWins(b) - ownWins(a))
}
