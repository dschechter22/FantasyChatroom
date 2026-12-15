// Calculations behind the Position Battles, Trade Network, Every Score and
// Season Chaos charts (components/InsightCharts.js).
import { pickups } from './lineupWeekly'

export const BATTLE_POS = ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST']
const CORE = g => g.type === 'REGULAR' || g.type === 'WINNERS_BRACKET'
const mean = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0)
const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))) }

// ---- 1. Position battles
// Every game split slot by slot: a team's started points at each position
// minus the opponent's. A position "swung" a game when its edge alone was
// bigger than the final margin, in the winner's favor.
export function positionBattles(data, keep) {
  const per = {}
  const games = []
  data.games.filter(g => CORE(g) && g.oppGame && keep(g)).forEach(g => {
    const edge = Object.fromEntries(BATTLE_POS.map(p => [p, 0]))
    let mine = 0, theirs = 0
    g.weeks.forEach(w => {
      const ow = g.oppGame.weeks.find(x => x.week === w.week)
      if (!ow) return
      w.players.forEach(p => { if (p.start && edge[p.pos] != null) { edge[p.pos] += p.pts; mine += p.pts } })
      ow.players.forEach(p => { if (p.start && edge[p.pos] != null) { edge[p.pos] -= p.pts; theirs += p.pts } })
    })
    if (!mine && !theirs) return
    const margin = mine - theirs
    const swung = BATTLE_POS.filter(p => margin !== 0 && Math.sign(edge[p]) === Math.sign(margin) && Math.abs(edge[p]) > Math.abs(margin))
    games.push({ g, edge, margin, swung })
    const m = (per[g.mgr] ||= { mgr: g.mgr, n: 0, w: 0, edge: {}, won: {}, lost: {}, best: {}, worst: {} })
    m.n++; if (margin > 0) m.w++
    BATTLE_POS.forEach(p => {
      m.edge[p] = (m.edge[p] || 0) + edge[p]
      if (!m.best[p] || edge[p] > m.best[p].v) m.best[p] = { v: edge[p], g }
      if (!m.worst[p] || edge[p] < m.worst[p].v) m.worst[p] = { v: edge[p], g }
    })
    swung.forEach(p => { if (margin > 0) m.won[p] = (m.won[p] || 0) + 1; else m.lost[p] = (m.lost[p] || 0) + 1 })
  })
  const rows = Object.values(per).map(m => ({
    ...m,
    avg: Object.fromEntries(BATTLE_POS.map(p => [p, m.edge[p] / m.n])),
    net: Object.fromEntries(BATTLE_POS.map(p => [p, (m.won[p] || 0) - (m.lost[p] || 0)])),
  }))
  // league-wide: how often each position swung a game at all
  const swingRate = Object.fromEntries(BATTLE_POS.map(p => [p, games.length ? games.filter(x => x.swung.includes(p)).length / games.length : 0]))
  return { rows, games: games.length, swingRate }
}

// ---- 2. Trade network
// Trades come from the weekly rosters (lib/lineupWeekly pickups): a player who
// moved from A to B in the same week someone moved from B to A. Each side is
// credited with what the players it got went on to start for it that season.
export function tradeNetwork(data, drafted) {
  const moves = pickups(data, () => true, drafted).filter(p => p.src === 'trade' && p.from)
  const trades = {}
  moves.forEach(p => {
    const pair = [p.mgr, p.from].sort()
    const k = `${p.year}|${p.week}|${pair.join('|')}`
    const t = (trades[k] ||= { key: k, year: p.year, week: p.week, a: pair[0], b: pair[1], got: { [pair[0]]: [], [pair[1]]: [] }, pts: { [pair[0]]: 0, [pair[1]]: 0 } })
    t.got[p.mgr].push(p); t.pts[p.mgr] += p.pts
  })
  return Object.values(trades).sort((x, y) => x.year - y.year || x.week - y.week)
}

// ---- 3. Every score
// One dot per regular-season game, raw or against that week's league average.
export function scoreRows(weekly, slugs) {
  const by = {}
  weekly.forEach(w => { if (!slugs || slugs.includes(w.slug)) (by[w.slug] ||= { slug: w.slug, mgr: w.mgr, games: [] }).games.push(w) })
  return Object.values(by).map(r => {
    const q = key => {
      const v = r.games.map(g => g[key]).sort((a, b) => a - b)
      const at = f => v[Math.min(v.length - 1, Math.floor(f * (v.length - 1)))]
      return { lo: at(0.25), med: at(0.5), hi: at(0.75), min: v[0], max: v[v.length - 1] }
    }
    return { ...r, s: q('s'), vs: q('vs') }
  })
}

// ---- 4. Season chaos
// Five measures per season, each turned into a z-score across seasons and
// averaged into one 0-100 score (50 = a typical season):
//   lead changes      weeks the first-place team changed hands
//   upset rate        games won by the team with the lower points-per-game so far
//   parity            spread of final win % (tighter = more chaotic, so negated)
//   playoff field set how late in the season the eventual playoff teams locked in
//   rank churn        average places each team moved per week
export function seasonChaos(weekly, teams, currentYear) {
  const years = [...new Set(weekly.map(w => w.year))].sort((a, b) => a - b)
  const champ = {}
  teams.forEach(t => { if (t.playoff_result === 'Champion') champ[t.season?.year] = t.manager?.name })
  const rows = years.map(y => {
    const wk = weekly.filter(w => w.year === y)
    const nW = Math.max(...wk.map(w => w.week))
    if (nW < 4) return null
    const spots = teams.filter(t => t.season?.year === y && t.made_playoffs).length || 6
    const acc = {}
    const ranks = []
    let leader = null, leadChanges = 0, upsets = 0, games = 0
    for (let n = 1; n <= nW; n++) {
      const thisWeek = wk.filter(w => w.week === n)
      // upset check before adding this week's result
      if (n >= 3) thisWeek.forEach(w => {
        const me = acc[w.tid], opp = thisWeek.find(o => o.s === w.o && o.o === w.s && o.tid !== w.tid)
        if (!me || !opp || !acc[opp.tid] || !w.win) return
        games++
        if (me.pf / me.g < acc[opp.tid].pf / acc[opp.tid].g) upsets++
      })
      thisWeek.forEach(w => { const a = (acc[w.tid] ||= { w: 0, pf: 0, g: 0 }); a.g++; a.pf += w.s; if (w.win) a.w++ })
      const order = Object.entries(acc).sort((a, b) => b[1].w - a[1].w || b[1].pf - a[1].pf).map(([tid]) => tid)
      ranks.push(order)
      if (leader && order[0] !== leader) leadChanges++
      leader = order[0]
    }
    const final = new Set(ranks[ranks.length - 1].slice(0, spots))
    let settled = 1
    ranks.forEach((o, i) => { const s = new Set(o.slice(0, spots)); if ([...s].some(t => !final.has(t))) settled = i + 2 })
    let moves = 0, cnt = 0
    for (let i = 1; i < ranks.length; i++) ranks[i].forEach((t, r) => { const p = ranks[i - 1].indexOf(t); if (p >= 0) { moves += Math.abs(p - r); cnt++ } })
    const pct = Object.values(acc).map(a => a.w / a.g)
    return {
      year: y, weeks: nW, live: y === currentYear && !champ[y], champ: champ[y] || null,
      leadChanges, upsetRate: games ? upsets / games : 0, winSpread: sd(pct),
      settled: Math.min(settled, nW), settledFrac: Math.min(settled, nW) / nW, churn: cnt ? moves / cnt : 0,
    }
  }).filter(Boolean)
  const keys = [['leadChanges', 1], ['upsetRate', 1], ['winSpread', -1], ['settledFrac', 1], ['churn', 1]]
  const stats = Object.fromEntries(keys.map(([k]) => [k, { m: mean(rows.map(r => r[k])), s: sd(rows.map(r => r[k])) || 1 }]))
  rows.forEach(r => {
    r.z = Object.fromEntries(keys.map(([k, sign]) => [k, sign * (r[k] - stats[k].m) / stats[k].s]))
    r.score = Math.max(0, Math.min(100, 50 + 15 * mean(Object.values(r.z))))
  })
  return rows
}
