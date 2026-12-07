// Seeding tiebreak, following ESPN's default for head-to-head points leagues:
// wins, then HEAD-TO-HEAD, then points for.
//
// Head-to-head only counts if every team in the tie has played every other the
// same number of times; otherwise it is skipped and points for decides. Seeds
// are handed out one at a time, and the teams still tied start again at
// head-to-head. (ESPN: "H2H Points League Playoff Seeding: How Tiebreakers Work")

// Seed order, best first. n teams; wins[i]; pf[i]; h2h is a flat n*n array where
// h2h[i*n + j] is how many times team i has beaten team j.
export function orderBySeed(n, wins, pf, h2h) {
  const byWins = [...Array(n).keys()].sort((a, b) => wins[b] - wins[a])
  const out = []
  for (let s = 0; s < n;) {
    let e = s
    while (e + 1 < n && wins[byWins[e + 1]] === wins[byWins[s]]) e++
    if (e === s) out.push(byWins[s])
    else out.push(...breakTie(byWins.slice(s, e + 1), n, pf, h2h))
    s = e + 1
  }
  return out
}

function breakTie(group, n, pf, h2h) {
  const left = group.slice()
  const out = []
  while (left.length > 1) {
    const meetings = h2h[left[0] * n + left[1]] + h2h[left[1] * n + left[0]]
    let even = true
    for (let a = 0; even && a < left.length; a++) {
      for (let b = a + 1; b < left.length; b++) {
        if (h2h[left[a] * n + left[b]] + h2h[left[b] * n + left[a]] !== meetings) { even = false; break }
      }
    }
    let pick = -1
    let pickNet = 0
    for (const i of left) {
      let net = 0
      if (even) for (const j of left) if (j !== i) net += h2h[i * n + j] - h2h[j * n + i]
      if (pick < 0 || net > pickNet || (net === pickNet && pf[i] > pf[pick])) { pick = i; pickNet = net }
    }
    out.push(pick)
    left.splice(left.indexOf(pick), 1)
  }
  out.push(left[0])
  return out
}

// n*n head-to-head matrix from rows that carry `id` and `h2h: { opponentId: wins }`.
export function h2hMatrix(rows, idx = new Map(rows.map((r, i) => [r.id, i]))) {
  const n = rows.length
  const m = new Int16Array(n * n)
  rows.forEach((r, i) => {
    Object.entries(r.h2h || {}).forEach(([oppId, wins]) => {
      const j = idx.get(oppId)
      if (j != null) m[i * n + j] = wins
    })
  })
  return m
}

// { teamId: { opponentId: wins } } from played matchups (rows with home_team /
// away_team ids and scores). Ties count for neither side.
export function h2hFromMatchups(matchups) {
  const out = {}
  const bump = (a, b) => { ((out[a] ||= {})[b] = (out[a][b] || 0) + 1) }
  matchups.forEach(m => {
    const h = m.home_team?.id ?? m.home_team_id
    const a = m.away_team?.id ?? m.away_team_id
    if (h == null || a == null || m.home_score == null || m.away_score == null) return
    if (m.home_score > m.away_score) bump(h, a)
    else if (m.away_score > m.home_score) bump(a, h)
  })
  return out
}

// Sort standings rows ({ id, wins, pf }) by wins, then head-to-head, then points for.
export function sortStandings(rows, matchups) {
  const h2h = h2hFromMatchups(matchups)
  const withH2h = rows.map(r => ({ ...r, h2h: h2h[r.id] || {} }))
  const order = orderBySeed(
    withH2h.length,
    withH2h.map(r => r.wins),
    withH2h.map(r => r.pf),
    h2hMatrix(withH2h),
  )
  return order.map(i => rows[i])
}
