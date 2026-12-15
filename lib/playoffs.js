// Playoff bracket and title odds for the Preweek and Postweek pages.
//
// Bracket (ESPN's settings for this league: no reseeding):
//   2021+  6 teams, seeds 1-2 on bye. Round 1: 3 v 6, 4 v 5.
//          Semis: 1 v (4/5 winner), 2 v (3/6 winner). Then the final.
//   2020-  8 teams, no byes. Round 1: 1 v 8, 4 v 5, 2 v 7, 3 v 6.
//          Semis: (1/8) v (4/5), (2/7) v (3/6). Then the final.
// Where a game is already in the database, the real pairing wins over the
// template, so a season that was played differently still shows what happened.

import { isPlayed } from './predictions.js'
import { orderBySeed, h2hMatrix } from './tiebreak.js'

export const ROUND_NAMES = ['Quarterfinals', 'Semifinals', 'Championship']

export function playoffFormat(year) {
  return year <= 2020 ? { spots: 8, byes: 0 } : { spots: 6, byes: 2 }
}

// Game slots: a side is { seed } or { winnerOf: slotIndex }.
const TEMPLATES = {
  6: [
    { round: 0, a: { seed: 3 }, b: { seed: 6 } },
    { round: 0, a: { seed: 4 }, b: { seed: 5 } },
    { round: 1, a: { seed: 1 }, b: { winnerOf: 1 } },
    { round: 1, a: { seed: 2 }, b: { winnerOf: 0 } },
    { round: 2, a: { winnerOf: 2 }, b: { winnerOf: 3 } },
  ],
  8: [
    { round: 0, a: { seed: 1 }, b: { seed: 8 } },
    { round: 0, a: { seed: 4 }, b: { seed: 5 } },
    { round: 0, a: { seed: 2 }, b: { seed: 7 } },
    { round: 0, a: { seed: 3 }, b: { seed: 6 } },
    { round: 1, a: { winnerOf: 0 }, b: { winnerOf: 1 } },
    { round: 1, a: { winnerOf: 2 }, b: { winnerOf: 3 } },
    { round: 2, a: { winnerOf: 4 }, b: { winnerOf: 5 } },
  ],
}

/** Regular-season seed order (team ids, best first) from buildRatings rows. */
export function seedOrder(rows) {
  return orderBySeed(rows.length, rows.map(r => r.wins), rows.map(r => r.pf), h2hMatrix(rows)).map(i => rows[i].id)
}

const kindOf = m => (m.is_mol_bowl ? 'molBowl' : m.is_consolation ? 'consolation' : 'bracket')

/**
 * The bracket as it stands. `poGames` are the season's playoff rows (any kind);
 * only results from weeks <= `throughWeek` count as decided.
 * Returns { weeks, games: [{ slot, round, week, aId, bId, aSeed, bSeed, row, winnerId }], byes, seedOf, consolation }.
 */
export function buildBracket({ seeds, poGames, firstWeek, year, throughWeek = Infinity }) {
  const { spots, byes } = playoffFormat(year)
  const tpl = TEMPLATES[spots]
  const seedOf = Object.fromEntries(seeds.slice(0, spots).map((id, i) => [id, i + 1]))
  const bracketRows = poGames.filter(m => kindOf(m) === 'bracket')
  const rowWeeks = [...new Set(bracketRows.map(m => m.week))].sort((a, b) => a - b)
  const start = rowWeeks.length ? Math.min(rowWeeks[0], firstWeek) : firstWeek
  const weeks = [start, start + 1, start + 2]

  const games = []
  const sideId = side => (side.seed ? seeds[side.seed - 1] : games[side.winnerOf]?.winnerId ?? null)
  tpl.forEach((g, slot) => {
    const week = weeks[g.round]
    let aId = sideId(g.a), bId = sideId(g.b)
    const has = (m, id) => m.home_team?.id === id || m.away_team?.id === id
    const inWeek = bracketRows.filter(m => m.week === week)
    // the real game: both teams if we know them, otherwise one of them
    let row = inWeek.find(m => aId && bId && has(m, aId) && has(m, bId))
      || inWeek.find(m => (aId && has(m, aId)) || (bId && has(m, bId)))
    if (row) {
      const ids = [row.home_team?.id, row.away_team?.id]
      if (aId && ids.includes(aId)) bId = ids.find(x => x !== aId)
      else if (bId && ids.includes(bId)) aId = ids.find(x => x !== bId)
      else [aId, bId] = ids
    }
    let winnerId = null
    if (row && row.week <= throughWeek && isPlayed(row)) {
      const aHome = row.home_team?.id === aId
      const sA = aHome ? row.home_score : row.away_score
      const sB = aHome ? row.away_score : row.home_score
      // a tied playoff game goes to the higher seed
      winnerId = sA > sB ? aId : sB > sA ? bId : ((seedOf[aId] || 99) < (seedOf[bId] || 99) ? aId : bId)
    }
    games.push({
      slot, round: g.round, week, aId, bId, aSeed: seedOf[aId] || null, bSeed: seedOf[bId] || null, row: row || null, winnerId,
      // for a side not decided yet, the game it comes from
      aFrom: aId ? null : g.a.winnerOf ?? null, bFrom: bId ? null : g.b.winnerOf ?? null,
    })
  })

  const consolation = poGames.filter(m => kindOf(m) !== 'bracket')
  return { weeks, games, byes: seeds.slice(0, byes), seedOf, consolation, spots }
}

let spare = null
const gauss = (m, sd) => {
  if (spare !== null) { const v = spare; spare = null; return m + sd * v }
  let u = 0, v = 0, s = 0
  do { u = Math.random() * 2 - 1; v = Math.random() * 2 - 1; s = u * u + v * v } while (s === 0 || s >= 1)
  const f = Math.sqrt((-2 * Math.log(s)) / s)
  spare = v * f
  return m + sd * u * f
}

/**
 * Plays out the rest of the bracket. `force` fixes one undecided slot's winner
 * ({ slot, winnerId }) for conditional odds. Returns { [teamId]: { semis, final, title } }:
 * the chance of reaching each stage (1 once it has been reached).
 */
export function simulateBracket({ bracket, ratingsById, sims = 8000, force = null }) {
  const { games } = bracket
  const tpl = TEMPLATES[bracket.spots]
  const out = {}
  const ids = new Set([...bracket.games.flatMap(g => [g.aId, g.bId]), ...bracket.byes].filter(Boolean))
  ids.forEach(id => { out[id] = { semis: 0, final: 0, title: 0 } })
  const trueRating = {}
  const winners = new Array(games.length)
  const stage = ['semis', 'final', 'title']

  for (let s = 0; s < sims; s++) {
    ids.forEach(id => {
      const r = ratingsById[id]
      trueRating[id] = r ? (r.ratingSD ? gauss(r.rating, r.ratingSD) : r.rating) : 0
    })
    games.forEach((g, i) => {
      const a = g.aId ?? winners[tpl[i].a.winnerOf]
      const b = g.bId ?? winners[tpl[i].b.winnerOf]
      let w
      if (g.winnerId) w = g.winnerId
      else if (force && force.slot === i) w = force.winnerId
      else w = gauss(trueRating[a], ratingsById[a]?.sigma || 22) >= gauss(trueRating[b], ratingsById[b]?.sigma || 22) ? a : b
      winners[i] = w
      if (out[w]) out[w][stage[g.round]]++
    })
    bracket.byes.forEach(id => { if (out[id]) out[id].semis++ })
  }
  Object.values(out).forEach(o => { o.semis /= sims; o.final /= sims; o.title /= sims })
  return out
}

/**
 * How far each team has gotten in a season that's still being played, for
 * filters that need an outcome before final standings are on file.
 * Returns { [teamId]: { made, missed, semis, finals, champ, mol } } (true only
 * once that's settled), or {} before the regular season is over.
 */
export function liveOutcomes({ teams, regMatchups, poGames, year, regWeeks, ratingsRows }) {
  const played = regMatchups.filter(isPlayed).map(m => m.week)
  if (!played.length || Math.max(...played) < regWeeks) return {}
  const seeds = seedOrder(ratingsRows)
  const bracket = buildBracket({ seeds, poGames, firstWeek: regWeeks + 1, year })
  const out = {}
  teams.forEach(t => { out[t.id] = { made: false, missed: true, semis: false, finals: false, champ: false, mol: false } })
  seeds.slice(0, bracket.spots).forEach(id => { if (out[id]) { out[id].made = true; out[id].missed = false } })
  const stage = ['semis', 'finals', 'champ']
  bracket.byes.forEach(id => { if (out[id]) out[id].semis = true })
  bracket.games.forEach(g => { if (g.winnerId && out[g.winnerId]) out[g.winnerId][stage[g.round]] = true })
  // later rounds imply the earlier ones
  Object.values(out).forEach(o => { if (o.champ) o.finals = true; if (o.finals) o.semis = true })
  poGames.filter(m => m.is_mol_bowl).forEach(m => [m.home_team?.id, m.away_team?.id].forEach(id => { if (out[id]) out[id].mol = true }))
  return out
}
