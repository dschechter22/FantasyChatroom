// Weekly ESPN lineups (2019 on, every week incl. playoffs), loaded on demand
// from public/data/lineup-weekly.json (built by scripts/build-lineup-history.mjs),
// plus the season in progress from the database (lib/lineupLive).
import { loadLiveLineups } from './lineupLive'

let cache = null
export function loadLineupWeekly() {
  if (!cache) {
    cache = fetch('/data/lineup-weekly.json')
      .then(r => (r.ok ? r.json() : null))
      .then(async d => {
        if (!d) return null
        const lastYear = Math.max(...d.games.map(g => g[0]))
        const live = await loadLiveLineups(lastYear)
        return expand(d, live?.games || [])
      })
      .catch(() => { cache = null; return null })
  }
  return cache
}

export const FLEX_OK = new Set(['RB', 'WR', 'TE'])
const FIXED = ['QB', 'RB', 'WR', 'TE', 'D/ST', 'K']

// games[]: { id, year, period, type, mgr, opp, total, oppTotal, result, weeks[] }
// weeks[]: { game, week, score, oppScore, players[] }
// players[]: { name, pos, slot, start, nfl, pts, proj }
function expand(d, liveGames = []) {
  const games = d.games.map(([year, period, type, m, o, total, oppTotal, result], id) => ({
    id, year, period, type: d.types[type], mgr: d.managers[m], opp: o < 0 ? null : d.managers[o], total, oppTotal, result, weeks: [],
  }))
  const weeks = d.weeks.map(([g, week, score, oppScore]) => {
    const w = { game: games[g], week, score, oppScore, players: [] }
    games[g].weeks.push(w)
    return w
  })
  d.rows.forEach(([w, p, slot, nfl, pts, proj]) => {
    const s = d.slots[slot]
    weeks[w].players.push({ name: d.players[p][0], pos: d.players[p][1], slot: s, start: s !== 'Bench' && s !== 'IR', nfl: d.nfl[nfl], pts, proj })
  })
  // seasons from the database, already in expanded form
  liveGames.forEach(lg => {
    const g = { id: games.length, year: lg.year, period: lg.period, type: lg.type, mgr: lg.mgr, opp: lg.opp, total: lg.total, oppTotal: lg.oppTotal, result: lg.result, weeks: [] }
    const w = { game: g, ...lg.week }
    g.weeks.push(w)
    games.push(g)
    weeks.push(w)
  })
  games.forEach(g => g.weeks.sort((a, b) => a.week - b.week))

  // Each season's lineup: the most common set of starting slots
  const cfgCount = {}
  weeks.forEach(w => {
    const c = {}
    w.players.forEach(p => { if (p.start) c[p.slot] = (c[p.slot] || 0) + 1 })
    const k = JSON.stringify(Object.entries(c).sort())
    const y = (cfgCount[w.game.year] ||= {})
    y[k] = (y[k] || 0) + 1
  })
  const slots = {}
  Object.entries(cfgCount).forEach(([y, m]) => {
    slots[y] = Object.fromEntries(JSON.parse(Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]))
  })

  // Opponent's game for the same period
  const byKey = new Map(games.map(g => [`${g.year}|${g.period}|${g.mgr}`, g]))
  games.forEach(g => { g.oppGame = g.opp ? byKey.get(`${g.year}|${g.period}|${g.opp}`) || null : null })

  // Playoff round labels (winners bracket): last period = Final, then Semifinal, then Quarterfinal
  const wbPeriods = {}
  games.forEach(g => { if (g.type === 'WINNERS_BRACKET') (wbPeriods[g.year] ||= new Set()).add(g.period) })
  games.forEach(g => {
    if (g.type !== 'WINNERS_BRACKET') return
    const ps = [...wbPeriods[g.year]].sort((a, b) => b - a)
    g.round = ['Final', 'Semifinal', 'Quarterfinal'][ps.indexOf(g.period)] || 'Playoffs'
  })
  return { games, weeks, slots, seasons: Object.keys(slots).map(Number).sort((a, b) => a - b) }
}

// Best lineup from one team-week's roster (IR excluded), by `key` ('pts' or 'proj').
// Fixed slots take the best at their position; FLEX takes the best RB/WR/TE left.
// Greedy is optimal here because FLEX is open to a superset of each fixed slot.
export function bestLineup(players, cfg, key = 'pts') {
  const pool = players.filter(p => p.slot !== 'IR').slice().sort((a, b) => (b[key] ?? 0) - (a[key] ?? 0))
  const used = new Set(), picks = []
  FIXED.forEach(pos => {
    let n = cfg[pos] || 0
    for (const p of pool) {
      if (!n) break
      if (p.pos === pos && !used.has(p)) { used.add(p); picks.push(p); n-- }
    }
  })
  let n = cfg.FLEX || 0
  for (const p of pool) {
    if (!n) break
    if (FLEX_OK.has(p.pos) && !used.has(p)) { used.add(p); picks.push(p); n-- }
  }
  return { picks, pts: picks.reduce((a, p) => a + p.pts, 0) }
}

// Could bench player b have taken starter s's slot directly?
export const fits = (b, s) => b.pos === s.slot || (s.slot === 'FLEX' && FLEX_OK.has(b.pos))

// Best single bench-for-starter swap in one team-week
export function bestSwap(players) {
  let best = null
  const bench = players.filter(p => !p.start && p.slot !== 'IR')
  players.filter(p => p.start).forEach(s => bench.forEach(b => {
    if (fits(b, s) && b.pts - s.pts > (best?.gain || 0)) best = { in: b, out: s, gain: b.pts - s.pts }
  }))
  return best
}

export const sum = (a, f = x => x) => a.reduce((t, x) => t + f(x), 0)
export const mean = a => (a.length ? sum(a) / a.length : 0)
export const sd = a => { const m = mean(a); return a.length > 1 ? Math.sqrt(sum(a, x => (x - m) ** 2) / (a.length - 1)) : 0 }

// ---------------------------------------------------------------------------
// Analyses. `keep(game)` narrows by manager / year; each returns plain data.
const CORE = g => g.type === 'REGULAR' || g.type === 'WINNERS_BRACKET'
const byMgr = (arr, f) => { const o = {}; arr.forEach(x => (o[f(x)] ||= []).push(x)); return o }

// 1. Lineup efficiency: started vs best possible, and losses a better lineup would have won
export function lineupEfficiency(data, keep) {
  const games = data.games.filter(g => CORE(g) && keep(g)).map(g => {
    const wk = g.weeks.map(w => {
      const best = bestLineup(w.players, data.slots[g.year])
      return { w, best: best.pts, swap: bestSwap(w.players) }
    })
    const best = sum(wk, x => x.best)
    const swap = wk.reduce((a, x) => (x.swap && x.swap.gain > (a?.gain || 0) ? { ...x.swap, week: x.w.week } : a), null)
    return { g, best, left: best - g.total, wk, swap, couldWin: g.result === 0 && g.opp && best > g.oppTotal, swapWins: g.result === 0 && swap && g.total + swap.gain > g.oppTotal }
  })
  const rows = Object.entries(byMgr(games, x => x.g.mgr)).map(([mgr, gs]) => {
    const nWeeks = sum(gs, x => x.wk.length)
    return {
      mgr, games: gs.length, weeks: nWeeks,
      eff: sum(gs, x => x.g.total) / sum(gs, x => x.best) * 100,
      leftPerWk: sum(gs, x => x.left) / nWeeks,
      losses: gs.filter(x => x.g.result === 0).length,
      couldWin: gs.filter(x => x.couldWin), swapWins: gs.filter(x => x.swapWins),
    }
  }).sort((a, b) => b.eff - a.eff)
  const regrets = games.filter(x => x.swapWins).sort((a, b) => (b.swap.gain - (b.g.oppTotal - b.g.total)) - (a.swap.gain - (a.g.oppTotal - a.g.total)))
  return { rows, regrets, lg: sum(games, x => x.g.total) / sum(games, x => x.best) * 100 }
}

// 2. Start/sit: vs. the lineup ESPN's projections would have set, and head-to-head calls
export function startSit(data, keep) {
  const per = {}
  data.games.filter(g => CORE(g) && keep(g)).forEach(g => g.weeks.forEach(w => {
    const m = (per[g.mgr] ||= { mgr: g.mgr, weeks: 0, gain: 0, calls: 0, right: 0, worst: null, best: null })
    const auto = bestLineup(w.players.map(p => ({ ...p, proj: p.proj ?? 0 })), data.slots[g.year], 'proj')
    m.weeks++
    m.gain += w.score - auto.pts
    const bench = w.players.filter(p => !p.start && p.slot !== 'IR' && p.proj > 0)
    w.players.filter(p => p.start).forEach(s => bench.forEach(b => {
      if (!fits(b, s)) return
      m.calls++
      if (s.pts >= b.pts) m.right++
      const gap = b.pts - s.pts
      if (!m.worst || gap > m.worst.gap) m.worst = { gap, s, b, g, week: w.week }
      // a "sharp call": started the player ESPN projected lower, and he outscored
      if (s.proj != null && b.proj > s.proj && -gap > (m.best?.gap || 0)) m.best = { gap: -gap, s, b, g, week: w.week }
    }))
  }))
  return Object.values(per).map(m => ({ ...m, gainPerWk: m.gain / m.weeks, pct: m.right / m.calls * 100 })).sort((a, b) => b.gainPerWk - a.gainPerWk)
}

// 3. Luck vs. projections (regular season). Win odds from the projected margin,
// using how far real margins land from projected ones (normal, league-wide spread).
const erf = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y }
const phi = x => 0.5 * (1 + erf(x / Math.SQRT2))
export function projectionLuck(data, keep) {
  const proj = w => sum(w.players.filter(p => p.start), p => p.proj ?? 0)
  const all = data.games.filter(g => g.type === 'REGULAR' && g.oppGame && g.result >= 0 && g.weeks[0] && g.oppGame.weeks[0]).map(g => {
    const w = g.weeks[0], ow = g.oppGame.weeks[0]
    return { g, w, ow, mp: proj(w), op: proj(ow) }
  })
  const sigma = sd(all.map(x => (x.w.score - x.ow.score) - (x.mp - x.op)))
  const per = {}
  all.filter(x => keep(x.g)).forEach(({ g, w, ow, mp, op }) => {
    const m = (per[g.mgr] ||= { mgr: g.mgr, n: 0, own: 0, opp: 0, xw: 0, w: 0, dogWins: [], favLosses: [] })
    const p = phi((mp - op) / sigma)
    m.n++
    m.own += w.score - mp
    m.opp += ow.score - op
    m.xw += p
    m.w += g.result
    const item = { g, mp, op, p, score: w.score, oppScore: ow.score, week: w.week }
    if (p < 0.35 && g.result === 1) m.dogWins.push(item)
    if (p > 0.65 && g.result === 0) m.favLosses.push(item)
  })
  return { sigma, rows: Object.values(per).map(m => ({ ...m, own: m.own / m.n, opp: m.opp / m.n, net: m.w - m.xw })).sort((a, b) => b.net - a.net) }
}

// 4. Nemesis players: opponents' starters who scored the most against each manager
export function nemesis(data, keep, victim) {
  const avg = {}
  data.games.filter(CORE).forEach(g => g.weeks.forEach(w => w.players.forEach(p => {
    if (!p.start) return
    const a = (avg[`${p.name}|${p.pos}`] ||= { s: 0, n: 0 }); a.s += p.pts; a.n++
  })))
  const per = {}
  data.games.filter(g => g.opp === victim && g.type !== 'LOSERS_CONSOLATION_LADDER' && keep(g)).forEach(g => g.weeks.forEach(w => w.players.forEach(p => {
    if (!p.start) return
    const k = `${p.name}|${p.pos}`
    const x = (per[k] ||= { name: p.name, pos: p.pos, pts: 0, n: 0, best: null, owners: {} })
    x.pts += p.pts; x.n++
    x.owners[g.mgr] = (x.owners[g.mgr] || 0) + 1
    if (!x.best || p.pts > x.best.pts) x.best = { pts: p.pts, year: g.year, week: w.week, mgr: g.mgr }
  })))
  return Object.entries(per).map(([k, x]) => ({ ...x, avg: x.pts / x.n, usual: avg[k].s / avg[k].n, lift: x.pts / x.n - avg[k].s / avg[k].n }))
    .sort((a, b) => b.pts - a.pts)
}

// 5. Playoff heroes and costly benchings (winners bracket)
export function playoffMoments(data, keep) {
  const games = data.games.filter(g => g.type === 'WINNERS_BRACKET' && keep(g))
  const heroes = []
  games.forEach(g => g.weeks.forEach((w, i) => w.players.forEach(p => {
    if (p.start && g.opp) heroes.push({ p, g, week: w.week, part: g.weeks.length > 1 ? `wk ${i + 1} of ${g.weeks.length}` : '' })
  })))
  heroes.sort((a, b) => b.p.pts - a.p.pts)
  const benchings = []
  games.forEach(g => {
    if (g.result !== 0 || !g.opp) return
    const best = g.weeks.reduce((a, w) => { const s = bestSwap(w.players); return s && s.gain > (a?.swap.gain || 0) ? { week: w.week, swap: s } : a }, null)
    if (best && g.total + best.swap.gain > g.oppTotal) benchings.push({ g, ...best, short: g.oppTotal - g.total })
  })
  benchings.sort((a, b) => ({ Final: 0, Semifinal: 1, Quarterfinal: 2 }[a.g.round] - { Final: 0, Semifinal: 1, Quarterfinal: 2 }[b.g.round]) || b.g.year - a.g.year)
  return { heroes, benchings, games }
}

// 6. Boom / bust: week-to-week spread of each player's started weeks
export function boomBust(data, keep, minStarts = 8) {
  const per = {}
  data.games.filter(g => CORE(g) && keep(g)).forEach(g => g.weeks.forEach(w => w.players.forEach(p => {
    if (!p.start) return
    const x = (per[`${p.name}|${p.pos}`] ||= { name: p.name, pos: p.pos, pts: [], mgrs: {}, years: new Set() })
    x.pts.push(p.pts); x.mgrs[g.mgr] = (x.mgrs[g.mgr] || 0) + 1; x.years.add(g.year)
  })))
  return Object.values(per).filter(x => x.pts.length >= minStarts).map(x => {
    const s = x.pts.slice().sort((a, b) => a - b)
    const q = f => s[Math.min(s.length - 1, Math.floor(f * s.length))]
    return { ...x, n: s.length, avg: mean(s), sd: sd(s), floor: q(0.2), ceil: q(0.8), cv: sd(s) / Math.max(1, mean(s)), mgr: Object.entries(x.mgrs).sort((a, b) => b[1] - a[1])[0][0] }
  })
}

// 7. Who got the most out of a player: points per start by manager
export function mostOutOf(data, keep, minStarts = 3) {
  const per = {}
  data.games.filter(g => CORE(g) && keep(g)).forEach(g => g.weeks.forEach(w => w.players.forEach(p => {
    if (!p.start) return
    const k = `${p.name}|${p.pos}`
    const x = (per[k] ||= { name: p.name, pos: p.pos, by: {} })
    const m = (x.by[g.mgr] ||= { mgr: g.mgr, pts: 0, n: 0, years: new Set() })
    m.pts += p.pts; m.n++; m.years.add(g.year)
  })))
  return Object.values(per).map(x => {
    const ms = Object.values(x.by).filter(m => m.n >= minStarts).map(m => ({ ...m, avg: m.pts / m.n, years: [...m.years].sort() })).sort((a, b) => b.avg - a.avg)
    return { name: x.name, pos: x.pos, ms, spread: ms.length > 1 ? ms[0].avg - ms[ms.length - 1].avg : 0 }
  }).filter(x => x.ms.length > 1)
}

// 8. In-season pickups: first week a player shows up on a manager's roster, if
// that manager didn't draft him. Trade = he moved from team A to B in the same
// week that someone moved from B to A; otherwise waiver / free agent.
export function pickups(data, keep, drafted) {
  const years = {}
  data.weeks.forEach(w => {
    const y = (years[w.game.year] ||= {})
    const wk = (y[w.week] ||= {})
    wk[w.game.mgr] = new Set(w.players.map(p => `${p.name}|${p.pos}`))
  })
  const started = {}
  data.games.filter(CORE).forEach(g => g.weeks.forEach(w => w.players.forEach(p => {
    if (!p.start) return
    const k = `${g.year}|${g.mgr}|${p.name}|${p.pos}`
    const x = (started[k] ||= []); x.push({ week: w.week, pts: p.pts })
  })))
  const out = []
  Object.entries(years).forEach(([y, weeks]) => {
    const ws = Object.keys(weeks).map(Number).sort((a, b) => a - b)
    const seen = {}
    ws.forEach((wk, i) => {
      const prev = i ? weeks[ws[i - 1]] : null
      Object.entries(weeks[wk]).forEach(([mgr, set]) => {
        set.forEach(k => {
          const sk = `${mgr}|${k}`
          if (seen[sk]) return
          seen[sk] = true
          const [name, pos] = k.split('|')
          if (drafted(Number(y), mgr, name)) return
          let src = 'waiver'
          const from = prev && Object.entries(prev).find(([m, s]) => m !== mgr && s.has(k))
          if (from) {
            const other = from[0]
            const back = [...prev[mgr]].some(q => !weeks[wk][mgr].has(q) && weeks[wk][other]?.has(q) && !prev[other].has(q))
            if (back) src = 'trade'
          }
          const st = (started[`${y}|${mgr}|${k}`] || []).filter(s => s.week >= wk)
          out.push({ year: Number(y), mgr, name, pos, week: wk, src, from: src === 'trade' ? from[0] : null, pts: sum(st, s => s.pts), starts: st.length })
        })
      })
    })
  })
  return out.filter(p => keep({ year: p.year, mgr: p.mgr }))
}

// 9. Kicker and defense: how many different ones a team started, and how they scored
export function streaming(data, keep) {
  const per = {}, lg = {}
  data.games.filter(g => g.type === 'REGULAR').forEach(g => g.weeks.forEach(w => w.players.forEach(p => {
    if (!p.start || (p.pos !== 'K' && p.pos !== 'D/ST')) return
    const l = (lg[`${g.year}|${p.pos}`] ||= { s: 0, n: 0 }); l.s += p.pts; l.n++
    if (!keep(g)) return
    const x = (per[`${g.year}|${g.mgr}|${p.pos}`] ||= { year: g.year, mgr: g.mgr, pos: p.pos, names: {}, pts: 0, n: 0 })
    x.names[p.name] = (x.names[p.name] || 0) + 1; x.pts += p.pts; x.n++
  })))
  return Object.values(per).map(x => {
    const l = lg[`${x.year}|${x.pos}`]
    return { ...x, distinct: Object.keys(x.names).length, ppg: x.pts / x.n, vs: x.pts / x.n - l.s / l.n, top: Object.entries(x.names).sort((a, b) => b[1] - a[1])[0] }
  })
}
