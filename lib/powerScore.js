// Power Score: one formula for every page.
//
// How dominant a team was over its regular season, compared with its own
// league that year and placed on one all-time scale:
//
// 1. Three stats, each relative to the team's own season:
//      PPG       team points per game / league average PPG that season
//      Median    team median score   / league average median that season
//      All-play  share of the rest of the league the team outscored each week
//    Win % is left out on purpose: who you happened to play is luck, and
//    all-play already measures how often a team would have won.
// 2. Season-length adjustment: each stat is pulled toward league average as
//    if the team had also played PRIOR_GAMES average games. Short seasons
//    swing further from average by chance, so they are pulled in harder.
//    16 is measured from the league's own history (2017-2026): a team's score
//    swings about 20% week to week while real team-to-team differences in PPG
//    are about 5%, which works out to about 16 games of noise.
// 3. Weighted the way the old formula weighted them (PPG 4, median 2,
//    all-play 2), each stat divided by its best value in league history.
// 4. Placed on a standardized scale: 50 is the average team-season in league
//    history and every 15 points is one standard deviation. No ceiling or
//    floor, and no single great or awful season sets the scale for the rest.
//
// The scale (the all-time bests, average and spread) comes from every
// team-season's full regular season, the current one included. A partial
// season (a past week's snapshot) is scored on that same scale, so its numbers
// can be compared with any other season's.

export const POWER_WEIGHTS = { ppg: 4, median: 2, allPlay: 2 }
export const PRIOR_GAMES = 16
export const SCALE_CENTER = 50
export const SCALE_PER_SD = 15

const KEYS = Object.keys(POWER_WEIGHTS)
const WEIGHT_TOTAL = KEYS.reduce((s, k) => s + POWER_WEIGHTS[k], 0)

const mean = arr => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0)
export const median = arr => {
  if (!arr.length) return 0
  const s = [...arr].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}
const isPlayed = m => m.home_score != null && m.away_score != null && (m.home_score > 0 || m.away_score > 0)

// Steps 1-2 for the teams of ONE season (or one snapshot of it).
// inputs: [{ avg, median, allPlay, games }] -- allPlay as a 0-1 share.
// Teams with no games come back null.
export function adjustedInputs(inputs) {
  const played = inputs.filter(x => x && x.games > 0)
  const lgAvg = mean(played.map(x => x.avg)) || 1
  const lgMed = mean(played.map(x => x.median)) || 1
  return inputs.map(x => {
    if (!x || !(x.games > 0)) return null
    const keep = x.games / (x.games + PRIOR_GAMES)
    return {
      ppg: 1 + (x.avg / lgAvg - 1) * keep,
      median: 1 + (x.median / lgMed - 1) * keep,
      allPlay: 0.5 + (x.allPlay - 0.5) * keep,
    }
  })
}

// Step 3: weighted score before the final scale.
const rawPower = (adj, bests) =>
  KEYS.reduce((s, k) => s + (adj[k] / (bests[k] || 1)) * 100 * POWER_WEIGHTS[k], 0) / WEIGHT_TOTAL

// The all-time scale from every team-season's adjusted inputs.
export function buildPowerScale(allAdjusted) {
  const adj = allAdjusted.filter(Boolean)
  if (!adj.length) return null
  const bests = Object.fromEntries(KEYS.map(k => [k, Math.max(...adj.map(a => a[k]))]))
  const raws = adj.map(a => rawPower(a, bests))
  const avg = mean(raws)
  const sd = Math.sqrt(mean(raws.map(r => (r - avg) ** 2))) || 1
  return { bests, mean: avg, sd }
}

// Step 4: final score for one team's adjusted inputs.
export function scoreAdjusted(adj, scale) {
  if (!adj || !scale) return null
  return SCALE_CENTER + SCALE_PER_SD * (rawPower(adj, scale.bests) - scale.mean) / scale.sd
}

// Power scores for the teams of one season or snapshot, in the same order.
// `get` maps a caller's row to { avg, median, allPlay, games }. Without a
// scale (the all-time one hasn't loaded yet) every score is null.
export function powerScores(rows, scale, get = r => r) {
  if (!scale) return rows.map(() => null)
  return adjustedInputs(rows.map(get)).map(a => scoreAdjusted(a, scale))
}

// Per team-season inputs from regular-season games already played.
// matchups need home/away scores, week, is_playoff and the two team ids
// (home_team_id, or a joined home_team.id); teams need id and season_id or
// season.year. Returns { [teamId]: { season, avg, median, allPlay, games } }.
export function teamSeasonInputs(matchups, teams) {
  const seasonOf = {}
  teams.forEach(t => { seasonOf[t.id] = t.season_id ?? t.season?.year })
  const idOf = (m, side) => m[`${side}_team`]?.id ?? m[`${side}_team_id`]
  const byTeam = {}
  const weeks = {}
  matchups.forEach(m => {
    if (m.is_playoff || !isPlayed(m)) return
    const h = idOf(m, 'home'), a = idOf(m, 'away')
    if (seasonOf[h] == null || seasonOf[a] == null) return
    const key = `${seasonOf[h]}|${m.week}`
    ;(weeks[key] ||= []).push([h, m.home_score], [a, m.away_score])
    ;(byTeam[h] ||= { season: seasonOf[h], scores: [], apSum: 0 }).scores.push(m.home_score)
    ;(byTeam[a] ||= { season: seasonOf[a], scores: [], apSum: 0 }).scores.push(m.away_score)
  })
  Object.values(weeks).forEach(field => {
    if (field.length < 2) return
    field.forEach(([id, s]) => {
      byTeam[id].apSum += field.filter(([o, x]) => o !== id && x < s).length / (field.length - 1)
    })
  })
  const out = {}
  Object.entries(byTeam).forEach(([id, d]) => {
    const n = d.scores.length
    out[id] = { season: d.season, avg: mean(d.scores), median: median(d.scores), allPlay: d.apSum / n, games: n }
  })
  return out
}

// Every team-season's final power score plus the all-time scale.
// Returns { scale, byTeam: { [teamId]: score }, details: { [teamId]: {...} } }
// where details holds each team's inputs (raw and season-relative), the
// league averages they were compared with, and its all-time rank.
export function buildPowerIndex(matchups, teams) {
  const inputs = teamSeasonInputs(matchups, teams)
  const bySeason = {}
  Object.entries(inputs).forEach(([id, x]) => { (bySeason[x.season] ||= []).push([id, x]) })
  const adjById = {}
  const leagueOf = {}
  Object.values(bySeason).forEach(list => {
    const xs = list.map(([, x]) => x)
    const adj = adjustedInputs(xs)
    const league = { avg: mean(xs.map(x => x.avg)), median: mean(xs.map(x => x.median)) }
    list.forEach(([id], i) => { adjById[id] = adj[i]; leagueOf[id] = league })
  })
  const scale = buildPowerScale(Object.values(adjById))
  const byTeam = {}
  Object.entries(adjById).forEach(([id, a]) => { byTeam[id] = scoreAdjusted(a, scale) })
  const order = Object.keys(byTeam).sort((a, b) => byTeam[b] - byTeam[a])
  const details = {}
  order.forEach((id, i) => {
    const x = inputs[id], lg = leagueOf[id]
    details[id] = {
      score: byTeam[id], rank: i + 1, of: order.length, games: x.games,
      ppg: x.avg, leaguePpg: lg.avg, ppgVsLeague: lg.avg ? x.avg / lg.avg - 1 : 0,
      median: x.median, leagueMedian: lg.median, medianVsLeague: lg.median ? x.median / lg.median - 1 : 0,
      allPlay: x.allPlay, adjusted: adjById[id],
    }
  })
  return { scale, byTeam, details }
}
