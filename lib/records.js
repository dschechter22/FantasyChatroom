// Greatest Games and the Record Book (Graphs page).
//
// One list of every head-to-head game in league history: 2019 on from the
// weekly ESPN lineups (lib/lineupWeekly, which has every player's line and the
// bracket type), earlier seasons from the database matchups (scores only).
//
// Greatest Games scores each game 0-100 on four things, then takes a weighted
// average (Closeness 30%, Stakes 30%, Scoring 20%, Big games 20%):
//   Scoring   points per week by both teams, against that season's average
//             game (so a 2017 shootout isn't judged by 2025 scoring), as a
//             percentile of every game ever
//   Closeness the final margin per week on a curve that falls off fast:
//             a tie 100, 1 point ~90, 5 points ~60, 10 ~35, 20 ~12 (scaled
//             to that season's spread of team scores)
//   Big games started players with a great day: top 10% of starters at that
//             position that season counts 1, top 2% counts 2. Percentile.
//             Seasons before 2019 have no player lines and sit at 50.
//   Stakes    playoff games by round (Championship 100, Semifinal 95,
//             Round 1 90, Mol Bowl 60, consolation 10). Regular-season games
//             by hindsight: flip the result, replay the final standings and
//             weigh what changed for whom (see regularStakes): a better seed
//             is worth more, a game that decided both teams' seasons beats
//             one that decided one, getting in beats knocking out, and early
//             weeks count for less. Tops out at 90.

import { playoffFormat } from './playoffs.js'
import { orderBySeed } from './tiebreak.js'

const isPlayed = m => m.home_score != null && m.away_score != null && (m.home_score > 0 || m.away_score > 0)
const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0)
const ROUNDS = ['Round 1', 'Semifinal', 'Championship']
// Playoff games decide both teams' seasons outright, so every winners-bracket
// round sits above the best a regular-season game can reach (90).
export const ROUND_STAKES = { Championship: 100, Semifinal: 95, 'Round 1': 90, 'Mol Bowl': 60, Consolation: 10 }

// 0-100 percentile of each value within the list (ties share the average rank)
function percentiles(vals) {
  const idx = vals.map((v, i) => [v, i]).filter(([v]) => v != null).sort((a, b) => a[0] - b[0])
  const out = vals.map(() => null)
  for (let i = 0; i < idx.length;) {
    let j = i
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++
    const p = idx.length > 1 ? ((i + j) / 2) / (idx.length - 1) * 100 : 50
    for (let k = i; k <= j; k++) out[idx[k][1]] = p
    i = j + 1
  }
  return out
}

/**
 * Every game: { key, year, week, weeks, kind: 'reg'|'po', round, src,
 *   w: { mgr, tid, slug, score, weekScores, players }, l: {...}, tie }
 * w is the winner. players: started players [{ name, pos, pts, week }] or null.
 * matchups: database rows of any kind (regular, playoff, consolation, Mol Bowl).
 */
export function buildGameList({ lw, teams, matchups }) {
  const teamById = Object.fromEntries(teams.map(t => [t.id, t]))
  const tidOf = {}
  teams.forEach(t => { if (t.season?.year && t.manager?.name) tidOf[`${t.season.year}|${t.manager.name}`] = t })
  const idOf = (m, side) => m[`${side}_team`]?.id ?? m[`${side}_team_id`]
  const seen = new Set()
  const rows = matchups.filter(m => {
    const k = m.id ?? `${m.season?.year}|${m.week}|${idOf(m, 'home')}|${idOf(m, 'away')}`
    if (seen.has(k)) return false
    seen.add(k)
    return isPlayed(m) && teamById[idOf(m, 'home')] && teamById[idOf(m, 'away')]
  })
  const yearOf = m => m.season?.year ?? teamById[idOf(m, 'home')]?.season?.year
  // Mol Bowls by year|week|both managers, to mark the lineup games
  const nameOf = id => teamById[id]?.manager?.name
  const molKey = (y, wk, a, b) => `${y}|${wk}|${[a, b].sort().join('|')}`
  const mol = new Set(rows.filter(m => m.is_mol_bowl).map(m => molKey(yearOf(m), m.week, nameOf(idOf(m, 'home')), nameOf(idOf(m, 'away')))))

  const side = (mgr, year, score, weekScores, players) => {
    const t = tidOf[`${year}|${mgr}`]
    return { mgr, tid: t?.id ?? null, slug: t?.manager?.slug ?? null, score, weekScores, players }
  }
  const make = (year, weeks, kind, round, src, a, b) => {
    const [w, l] = a.score >= b.score ? [a, b] : [b, a]
    return { key: `${year}|${weeks[0]}|${w.mgr}|${l.mgr}`, year, week: weeks[0], weeks, kind, round, src, w, l, tie: a.score === b.score }
  }

  const out = []
  const lwYears = new Set(lw?.seasons || [])
  if (lw) {
    // winners-bracket rounds in play order: Round 1, Semifinal, Championship
    const wbPeriods = {}
    lw.games.forEach(g => { if (g.type === 'WINNERS_BRACKET') (wbPeriods[g.year] ||= new Set()).add(g.period) })
    lw.games.forEach(g => {
      if (!g.opp || !g.oppGame || g.mgr > g.opp) return
      lwYears.add(g.year)
      const weeks = g.weeks.map(w => w.week)
      const started = gm => gm.weeks.flatMap(w => w.players.filter(p => p.start).map(p => ({ name: p.name, pos: p.pos, pts: p.pts, week: w.week })))
      let kind = 'po', round
      if (g.type === 'REGULAR') { kind = 'reg'; round = null }
      else if (g.type === 'WINNERS_BRACKET') {
        const ps = [...wbPeriods[g.year]].sort((a, b) => a - b)
        round = ROUNDS[ps.indexOf(g.period) + (3 - Math.max(3, ps.length))] || 'Round 1'
      } else round = weeks.some(wk => mol.has(molKey(g.year, wk, g.mgr, g.opp))) ? 'Mol Bowl' : 'Consolation'
      out.push(make(g.year, weeks, kind, round, g,
        side(g.mgr, g.year, g.total, g.weeks.map(w => w.score), started(g)),
        side(g.opp, g.year, g.oppTotal, g.oppGame.weeks.map(w => w.score), started(g.oppGame))))
    })
  }

  // Seasons the lineups don't cover: database games. Anything after that
  // season's regular season is a playoff game whatever its flags say, and a
  // two-week round's rows (one per week) become one game. The bracket is
  // traced from the championship game back, round by round (the same walk as
  // lib/playoffs bracketOutcomes).
  const byYear = {}
  rows.forEach(m => { const y = yearOf(m); if (y != null && !lwYears.has(y)) (byYear[y] ||= []).push(m) })
  Object.entries(byYear).forEach(([yr, list]) => {
    const year = Number(yr)
    const { regWeeks, roundWeeks } = playoffFormat(year)
    const isReg = m => !m.is_playoff && !m.is_consolation && !m.is_mol_bowl && m.week <= regWeeks
    list.filter(isReg).forEach(m => {
      const h = nameOf(idOf(m, 'home')), a = nameOf(idOf(m, 'away'))
      out.push(make(year, [m.week], 'reg', null, m,
        side(h, year, m.home_score, [m.home_score], null),
        side(a, year, m.away_score, [m.away_score], null)))
    })
    // playoff games by round and pairing
    const po = {}
    list.filter(m => !isReg(m)).forEach(m => {
      const round = Math.max(1, Math.ceil((m.week - regWeeks) / roundWeeks))
      const [x, y] = [idOf(m, 'home'), idOf(m, 'away')].sort()
      const gm = (po[`${round}|${x}|${y}`] ||= { round, ids: [x, y], rows: [], mol: false, cons: false })
      gm.rows.push(m)
      if (m.is_mol_bowl) gm.mol = true
      if (m.is_consolation) gm.cons = true
    })
    const games = Object.values(po).map(gm => {
      gm.rows.sort((a, b) => a.week - b.week)
      const pts = id => gm.rows.map(m => (idOf(m, 'home') === id ? m.home_score : m.away_score))
      gm.scores = Object.fromEntries(gm.ids.map(id => [id, pts(id)]))
      gm.total = id => gm.scores[id].reduce((s, v) => s + v, 0)
      gm.winner = gm.total(gm.ids[0]) >= gm.total(gm.ids[1]) ? gm.ids[0] : gm.ids[1]
      gm.loser = gm.ids.find(id => id !== gm.winner)
      return gm
    })
    const main = games.filter(gm => !gm.mol && !gm.cons)
    const roundOf = new Map()
    if (main.length) {
      const rounds = [...new Set(main.map(gm => gm.round))].sort((a, b) => a - b)
      const champ = teams.find(t => t.season?.year === year && t.playoff_result === 'Champion')?.id
      const last = main.filter(gm => gm.round === rounds[rounds.length - 1])
      const final = last.find(gm => gm.ids.includes(champ)) || last[0]
      roundOf.set(final, 'Championship')
      let alive = new Set(final.ids)
      rounds.slice(0, -1).reverse().forEach((rd, i) => {
        const next = new Set(alive)
        main.filter(gm => gm.round === rd && alive.has(gm.winner) && !alive.has(gm.loser)).forEach(gm => {
          roundOf.set(gm, ROUNDS[Math.max(0, 1 - i)])
          next.add(gm.loser)
        })
        alive = next
      })
    }
    games.forEach(gm => {
      const round = gm.mol ? 'Mol Bowl' : roundOf.get(gm) || 'Consolation'
      const [x, y] = gm.ids
      // the database keeps a two-week round as one row holding the two-week
      // total: no single-week scores to give (weekScores null)
      const lump = roundWeeks > 1 && gm.rows.length === 1
      const weeks = lump ? [gm.rows[0].week, gm.rows[0].week + 1] : gm.rows.map(m => m.week)
      out.push(make(year, weeks, 'po', round, gm.rows[0],
        side(nameOf(x), year, gm.total(x), lump ? null : gm.scores[x], null),
        side(nameOf(y), year, gm.total(y), lump ? null : gm.scores[y], null)))
    })
  })
  return out.sort((a, b) => a.year - b.year || a.week - b.week)
}

// What a final seed is worth to a team (0 = missed the playoffs). Making the
// field is most of it; a bye and the #1 seed add on top, and each seed line
// is worth a little. 6 spots, 2 byes: #1 100, #2 87, #3 54 ... #6 45.
// 8 spots, no byes (through 2020): #1 76 ... #8 45.
export function seedValue(seed, spots, byes) {
  if (seed > spots) return 0
  return 45 + 3 * (spots - seed) + (seed <= byes ? 30 : 0) + (seed === 1 ? 10 : 0)
}

// Regular-season stakes by hindsight: flip each result, re-seed the year,
// and measure what changed for whom.
//   each team's swing = seed value with the real result minus with it flipped.
//     Gains count in full, losses at 70% (putting a team in the playoffs is
//     worth more than knocking one out).
//   both teams: winner + loser + the smaller of the two, so a game that
//     decided both teams' seasons outweighs one that decided only one.
//   other teams whose seeds moved count at 30%.
//   timing: x(0.3 + 0.7 * late^1.5); week 3 of 14 counts ~37%, the last week 100%.
//   0-100: 8 + 82 * (1 - e^(-raw/45)), so a regular-season game tops out at 90.
const GAIN = 1, LOSS = 0.7, OTHERS = 0.3, STAKE_SCALE = 45
const swingW = d => (d > 0 ? GAIN * d : LOSS * -d)
function regularStakes(games) {
  const out = new Map()
  const byYear = {}
  games.filter(g => g.kind === 'reg').forEach(g => (byYear[g.year] ||= []).push(g))
  Object.entries(byYear).forEach(([yr, list]) => {
    const names = [...new Set(list.flatMap(g => [g.w.mgr, g.l.mgr]))]
    const n = names.length
    const ix = Object.fromEntries(names.map((x, i) => [x, i]))
    const wins = new Array(n).fill(0), pf = new Array(n).fill(0)
    const h2h = new Int16Array(n * n)
    list.forEach(g => {
      const a = ix[g.w.mgr], b = ix[g.l.mgr]
      pf[a] += g.w.score; pf[b] += g.l.score
      if (g.tie) { wins[a] += 0.5; wins[b] += 0.5 } else { wins[a]++; h2h[a * n + b]++ }
    })
    const { spots, byes } = playoffFormat(Number(yr))
    const values = () => {
      const v = new Array(n).fill(0)
      orderBySeed(n, wins, pf, h2h).forEach((t, i) => { v[t] = seedValue(i + 1, spots, byes) })
      return v
    }
    const seedOf = () => { const s = new Array(n); orderBySeed(n, wins, pf, h2h).forEach((t, i) => { s[t] = i + 1 }); return s }
    const base = values(), baseSeed = seedOf()
    const lastWeek = Math.max(...list.map(g => g.week))
    list.forEach(g => {
      const late = g.week / lastWeek
      const timing = 0.3 + 0.7 * late ** 1.5
      if (g.tie) { out.set(g, { stakes: 8, why: null }); return }
      const a = ix[g.w.mgr], b = ix[g.l.mgr]
      wins[a]--; wins[b]++; h2h[a * n + b]--; h2h[b * n + a]++
      const flip = values(), flipSeed = seedOf()
      wins[a]++; wins[b]--; h2h[a * n + b]++; h2h[b * n + a]--
      const p = swingW(base[a] - flip[a]), q = swingW(base[b] - flip[b])
      let others = 0, othersField = false
      for (let t = 0; t < n; t++) {
        if (t === a || t === b) continue
        others += swingW(base[t] - flip[t])
        if ((base[t] > 0) !== (flip[t] > 0)) othersField = true
      }
      const raw = (p + q + Math.min(p, q) + OTHERS * others) * timing
      const stakes = 8 + 82 * (1 - Math.exp(-raw / STAKE_SCALE))
      // why: the biggest thing the result did
      const inW = base[a] > 0 && flip[a] === 0, outL = base[b] === 0 && flip[b] > 0
      const byeOf = (s, t) => byes && s[t] <= byes
      const bye = byeOf(baseSeed, a) !== byeOf(flipSeed, a) || byeOf(baseSeed, b) !== byeOf(flipSeed, b)
      const top = (baseSeed[a] === 1) !== (flipSeed[a] === 1) || (baseSeed[b] === 1) !== (flipSeed[b] === 1)
      const why = inW && outL ? 'Swung a playoff spot between them'
        : inW ? `Put ${g.w.mgr} in the playoffs`
        : outL ? `Kept ${g.l.mgr} out of the playoffs`
        : bye ? 'Decided a first-round bye'
        : top ? 'Decided the #1 seed'
        : othersField ? 'Changed the playoff field'
        : null
      out.set(g, { stakes, why, raw })
    })
  })
  return out
}

export const WEIGHTS = { scoring: 0.2, close: 0.3, big: 0.2, stakes: 0.3 }
const CLOSE_SCALE = 0.35
/** Every game scored. Returns games with .f = { scoring, close, big, stakes }, .score, .why, .greats */
export function scoreGames(games) {
  // great-day cutoffs per season and position (starters)
  const pool = {}
  games.forEach(g => [g.w, g.l].forEach(s => (s.players || []).forEach(p => (pool[`${g.year}|${p.pos}`] ||= []).push(p.pts))))
  const cut = {}
  Object.entries(pool).forEach(([k, v]) => {
    const s = [...v].sort((a, b) => a - b)
    cut[k] = { p90: s[Math.floor(s.length * 0.9)], p98: s[Math.floor(s.length * 0.98)] }
  })
  const seasonAvg = {}
  const byYear = {}
  games.forEach(g => (byYear[g.year] ||= []).push((g.w.score + g.l.score) / g.weeks.length))
  Object.entries(byYear).forEach(([y, v]) => { const m = mean(v); seasonAvg[y] = { m, sd: Math.sqrt(mean(v.map(x => (x - m) ** 2))) || 1 } })
  // spread of one team's weekly score each season (for closeness)
  const teamPts = {}
  games.forEach(g => { if (g.w.weekScores && g.l.weekScores) (teamPts[g.year] ||= []).push(...g.w.weekScores, ...g.l.weekScores) })
  const teamSd = {}
  Object.entries(teamPts).forEach(([y, v]) => { const m = mean(v); teamSd[y] = Math.sqrt(mean(v.map(x => (x - m) ** 2))) || 25 })
  const reg = regularStakes(games)

  const rows = games.map(g => {
    const nW = g.weeks.length
    const has = !!(g.w.players && g.l.players)
    const greats = []
    let big = null
    if (has) {
      big = 0
      ;[[g.w, 'w'], [g.l, 'l']].forEach(([s, sd]) => s.players.forEach(p => {
        const c = cut[`${g.year}|${p.pos}`]
        if (!c || p.pts < c.p90) return
        const elite = p.pts >= c.p98
        big += elite ? 2 : 1
        greats.push({ ...p, mgr: s.mgr, side: sd, elite })
      }))
      big /= nW
      greats.sort((a, b) => b.pts - a.pts)
    }
    const sa = seasonAvg[g.year]
    const stake = g.kind === 'po' ? { stakes: ROUND_STAKES[g.round] ?? 10, why: g.round } : reg.get(g) || { stakes: 10, why: null }
    const margin = (g.w.score - g.l.score) / nW
    // closeness decays fast: 100 at a tie, ~90 at 1 point, ~60 at 5, ~35 at
    // 10, ~12 at 20 (scaled to that season's spread of team scores)
    const close = 100 * Math.exp(-margin / (CLOSE_SCALE * (teamSd[g.year] || 25)))
    return { g, z: ((g.w.score + g.l.score) / nW - sa.m) / sa.sd, margin, close, big, greats, ...stake }
  })
  const pS = percentiles(rows.map(r => r.z))
  const pB = percentiles(rows.map(r => r.big))
  return rows.map((r, i) => {
    const f = { scoring: pS[i], close: r.close, big: pB[i], stakes: r.stakes }
    const score = WEIGHTS.scoring * f.scoring + WEIGHTS.close * f.close + WEIGHTS.big * (f.big ?? 50) + WEIGHTS.stakes * f.stakes
    return { ...r.g, f, score, why: r.why, greats: r.greats, margin: r.margin, combined: r.g.w.score + r.g.l.score }
  })
}

// ── Record Book ──────────────────────────────────────────────────────────
// Each category: { id, title, note, rows: top 20 [{ value, main, sub, drill }] }
const top = (list, key, n = 20, asc = false) => [...list].sort((a, b) => (asc ? key(a) - key(b) : key(b) - key(a))).slice(0, n)
const POS = ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST']
const f1 = v => v.toFixed(1)
const f2 = v => v.toFixed(2)

/**
 * games: buildGameList output (consolation games are dropped here). power: powerRows output (team seasons).
 * year / mgr: optional filters (a season; a manager's name). With a manager,
 * team and player records are that manager's own, and head-to-head records
 * are games that manager played in.
 * Returns [{ section, cats: [category] }].
 */
export function recordBook({ games: all, power, year = null, mgr = null }) {
  // consolation games are left out: lineups there are often abandoned (the Mol Bowl stays in)
  const games = all.filter(g => g.round !== 'Consolation' && (year == null || g.year === year))
  const mine = s => !mgr || s.mgr === mgr
  const either = g => !mgr || g.w.mgr === mgr || g.l.mgr === mgr
  const gameDrill = (g, s, wk) => (s.tid ? { type: 'game', tid: s.tid, week: wk ?? g.week, playoff: g.kind === 'po' } : null)
  // two-week playoff games (2019-20) name the single week a record came from
  const when = (g, wk) => `${g.year} · ${g.kind === 'po' ? `${g.round}${g.weeks.length > 1 && wk != null ? `, wk ${wk} of 2` : ''}` : `Wk ${wk ?? g.week}`}`

  // one row per team per week of a game
  let teamWeeks = []
  // (games without single-week scores, the database's lumped two-week rounds, are skipped)
  games.filter(g => g.w.weekScores).forEach(g => g.weeks.forEach((wk, i) => {
    const ws = g.w.weekScores[i], ls = g.l.weekScores[i]
    teamWeeks.push({ g, wk, s: g.w, opp: g.l, pts: ws, oppPts: ls })
    teamWeeks.push({ g, wk, s: g.l, opp: g.w, pts: ls, oppPts: ws })
  }))
  // score vs that week's league average (every team, before the manager filter)
  const wkAvg = {}
  teamWeeks.forEach(t => { const k = `${t.g.year}|${t.wk}`; (wkAvg[k] ||= []).push(t.pts) })
  const allTW = teamWeeks
  // the game's own result (two-week playoff games are decided on the total)
  const won = t => (t.s === t.g.w && !t.g.tie)
  const players = []
  games.forEach(g => [g.w, g.l].forEach(s => (s.players || []).forEach(p => { if (mine(s)) players.push({ ...p, g, s }) })))
  const pRow = (x, v = x.pts) => ({ value: f2(v), main: `${x.name} (${x.pos})`, sub: `${x.s.mgr} · ${when(x.g, x.week)}`, drill: gameDrill(x.g, x.s, x.week) })
  const tRow = (t, v, extra = '') => ({ value: v, main: t.s.mgr, sub: `${extra}${when(t.g, t.wk)}`, drill: gameDrill(t.g, t.s, t.wk) })
  // i: one week of the game; left out, the whole game (two-week playoff games show both weeks' total)
  const gRow = (g, v, i) => ({
    value: v, main: `${g.w.mgr} ${f1(i == null ? g.w.score : g.w.weekScores[i])} – ${f1(i == null ? g.l.score : g.l.weekScores[i])} ${g.l.mgr}`,
    sub: `${when(g, g.weeks[i ?? 0])}${i == null && g.weeks.length > 1 ? ' (2 weeks)' : ''}`, drill: gameDrill(g, g.w, g.weeks[i ?? 0]),
  })
  teamWeeks = allTW.filter(t => mine(t.s))
  const gameWeeks = games.filter(g => either(g) && g.w.weekScores).flatMap(g => g.weeks.map((wk, i) => ({ g, i, wk, a: g.w.weekScores[i], b: g.l.weekScores[i] })))
  // Head-to-head records (combined, margin, closest, title score) only use
  // one-week matchups: a week of a two-week playoff game (2019-20) isn't a
  // result on its own, and its total isn't one week's work. Records about one
  // team's score in one week still count each week of those games.
  const oneWeek = games.filter(g => g.weeks.length === 1 && either(g))
  const real = gameWeeks.filter(x => x.g.weeks.length === 1)

  const sections = []

  // Players, one game
  const benchRows = []
  games.forEach(g => (g.src?.weeks ? [g.src, g.src.oppGame] : []).forEach(gm => gm && gm.weeks.forEach(w => w.players.forEach(p => {
    if (!p.start && p.slot !== 'IR' && (!mgr || gm.mgr === mgr)) benchRows.push({ name: p.name, pos: p.pos, pts: p.pts, week: w.week, g, s: gm.mgr === g.w.mgr ? g.w : g.l })
  }))))
  sections.push({ section: 'Players · single game', note: 'Started players, 2019 on', cats: [
    { id: 'p-best', title: 'Best single-game performance', rows: top(players, x => x.pts).map(x => pRow(x)) },
    ...POS.map(pos => ({ id: `p-${pos}`, title: `Most points in a game · ${pos}`, rows: top(players.filter(x => x.pos === pos), x => x.pts).map(x => pRow(x)) })),
    { id: 'p-bench', title: 'Biggest game left on the bench', rows: top(benchRows, x => x.pts).map(x => pRow(x)) },
    { id: 'p-dud', title: 'Biggest dud (lowest starter score)', rows: top(players, x => x.pts, 20, true).map(x => pRow(x)) },
  ] })

  // Teams, one game
  const benchPts = []
  games.forEach(g => (g.src?.weeks ? [g.src, g.src.oppGame] : []).forEach(gm => gm && gm.weeks.forEach(w => {
    if (mgr && gm.mgr !== mgr) return
    const pts = w.players.filter(p => !p.start && p.slot !== 'IR').reduce((s, p) => s + p.pts, 0)
    benchPts.push({ g, wk: w.week, s: gm.mgr === g.w.mgr ? g.w : g.l, pts })
  })))
  const vsAvg = t => t.pts / mean(wkAvg[`${t.g.year}|${t.wk}`]) - 1
  const realTW = teamWeeks.filter(t => t.g.round !== 'Consolation')
  sections.push({ section: 'Teams · single game', note: 'Every season, one week at a time', cats: [
    { id: 't-high', title: 'Highest score', rows: top(teamWeeks, t => t.pts).map(t => tRow(t, f2(t.pts), `vs ${t.opp.mgr} · `)) },
    { id: 't-low', title: 'Lowest score', rows: top(teamWeeks, t => t.pts, 20, true).map(t => tRow(t, f2(t.pts), `vs ${t.opp.mgr} · `)) },
    { id: 't-dom', title: 'Most dominant week (vs. league average)', rows: top(teamWeeks.filter(t => (wkAvg[`${t.g.year}|${t.wk}`] || []).length >= 6), vsAvg).map(t => tRow(t, `+${Math.round(vsAvg(t) * 100)}%`, `${f1(t.pts)} pts · `)) },
    { id: 't-comb', title: 'Highest combined score', rows: top(real, x => x.a + x.b).map(x => gRow(x.g, f2(x.a + x.b), x.i)) },
    { id: 't-blow', title: 'Biggest blowout', rows: top(real, x => Math.abs(x.a - x.b)).map(x => gRow(x.g, f2(Math.abs(x.a - x.b)), x.i)) },
    { id: 't-close', title: 'Closest game', rows: top(oneWeek, g => g.w.score - g.l.score, 20, true).map(g => gRow(g, f2(g.w.score - g.l.score))) },
    { id: 't-hiloss', title: 'Highest score in a loss', rows: top(realTW.filter(t => !won(t) && !t.g.tie && t.g.weeks.length === 1), t => t.pts).map(t => tRow(t, f2(t.pts), `lost to ${t.opp.mgr} · `)) },
    { id: 't-lowwin', title: 'Lowest score in a win', rows: top(realTW.filter(t => won(t) && t.g.weeks.length === 1), t => t.pts, 20, true).map(t => tRow(t, f2(t.pts), `beat ${t.opp.mgr} · `)) },
    { id: 't-bench', title: 'Most points left on the bench', rows: top(benchPts, x => x.pts).map(x => ({ value: f2(x.pts), main: x.s.mgr, sub: when(x.g, x.wk), drill: gameDrill(x.g, x.s, x.wk) })) },
  ] })

  // Playoffs
  const wb = teamWeeks.filter(t => t.g.kind === 'po' && ['Round 1', 'Semifinal', 'Championship'].includes(t.g.round))
  const champWeeks = wb.filter(t => t.g.round === 'Championship')
  const wbPlayers = players.filter(x => ['Round 1', 'Semifinal', 'Championship'].includes(x.g.round))
  const runs = {}
  wb.forEach(t => {
    const k = `${t.g.year}|${t.s.mgr}`
    const r = (runs[k] ||= { year: t.g.year, s: t.s, pts: 0, wks: 0, games: new Set(), wins: new Set(), champ: false, last: t })
    r.pts += t.pts; r.wks++; r.games.add(t.g)
    if (won(t)) r.wins.add(t.g)
    if (t.g.round === 'Championship' && won(t)) r.champ = true
    if (t.wk > r.last.wk) r.last = t
  })
  const runList = Object.values(runs).filter(r => r.games.size >= 2)
  // one player's playoff run for one team: started weeks in the winners bracket
  const pRuns = {}
  wbPlayers.forEach(x => {
    const k = `${x.g.year}|${x.s.mgr}|${x.name}|${x.pos}`
    const r = (pRuns[k] ||= { name: x.name, pos: x.pos, year: x.g.year, s: x.s, pts: 0, wks: 0, champ: false })
    r.pts += x.pts; r.wks++
    if (x.g.round === 'Championship' && x.s === x.g.w && !x.g.tie) r.champ = true
  })
  const pRunList = Object.values(pRuns).filter(r => r.wks >= 2)
  const titleWins = oneWeek.filter(g => g.round === 'Championship' && !g.tie && mine(g.w))
  sections.push({ section: 'Playoffs', note: 'Winners bracket', cats: [
    { id: 'po-game', title: 'Best playoff game', rows: top(wb, t => t.pts).map(t => tRow(t, f2(t.pts), `vs ${t.opp.mgr} · `)) },
    { id: 'po-champ', title: 'Best championship game', rows: top(champWeeks, t => t.pts).map(t => tRow(t, f2(t.pts), `${won(t) ? 'won' : 'lost'} vs ${t.opp.mgr} · `)) },
    { id: 'po-run', title: 'Best playoff run (points per week)', rows: top(runList, r => r.pts / r.wks).map(r => ({ value: f1(r.pts / r.wks), main: r.s.mgr, sub: `${r.year} · ${r.wins.size}-${r.games.size - r.wins.size}${r.champ ? ', champion' : ''} · ${f1(r.pts)} pts in ${r.wks} wks`, drill: r.s.tid ? { type: 'team', id: r.s.tid } : null })) },
    { id: 'po-prun', title: 'Best player playoff run (points per week)', note: 'started at least 2 playoff weeks', rows: top(pRunList, r => r.pts / r.wks).map(r => ({ value: f1(r.pts / r.wks), main: `${r.name} (${r.pos})`, sub: `${r.s.mgr} · ${r.year} · ${r.wks} wks, ${f1(r.pts)} pts${r.champ ? ' · champion' : ''}`, drill: { type: 'player', name: r.name, pos: r.pos } })) },
    { id: 'po-player', title: 'Best player game in the playoffs', rows: top(wbPlayers, x => x.pts).map(x => pRow(x)) },
    { id: 'po-cplayer', title: 'Best player game in a championship', rows: top(wbPlayers.filter(x => x.g.round === 'Championship'), x => x.pts).map(x => pRow(x)) },
    { id: 'po-lowtitle', title: 'Lowest score to win a title', note: 'one-week finals', rows: top(titleWins, g => g.w.score, 20, true).map(g => gRow(g, f2(g.w.score))) },
  ] })

  // Seasons
  const pSeason = {}
  games.filter(g => g.kind === 'reg').forEach(g => (g.src?.weeks ? [g.src, g.src.oppGame] : []).forEach(gm => gm && gm.weeks.forEach(w => w.players.forEach(p => {
    const k = `${g.year}|${p.name}|${p.pos}`
    if (mgr && gm.mgr !== mgr) return
    const x = (pSeason[k] ||= { name: p.name, pos: p.pos, year: g.year, pts: 0, weeks: 0, mgrs: {} })
    x.pts += p.pts; x.weeks++
    x.mgrs[gm.mgr] = (x.mgrs[gm.mgr] || 0) + 1
  }))))
  const pSeasons = Object.values(pSeason)
  const sRow = x => ({
    value: f1(x.pts), main: `${x.name}`,
    sub: `${x.year} · ${Object.entries(x.mgrs).sort((a, b) => b[1] - a[1]).map(([m]) => m).join(', ')} · ${f1(x.pts / x.weeks)} per wk`,
    drill: { type: 'player', name: x.name, pos: x.pos },
  })
  const done = (power || []).filter(r => r.games > 0 && (year == null || r.year === year) && (!mgr || r.name === mgr))
  const teamRow = (r, v, sub) => ({ value: v, main: r.name, sub: `${r.year} · ${sub}`, drill: { type: 'team', id: r.id } })
  sections.push({ section: 'Seasons', note: 'Regular season', cats: [
    { id: 's-power', title: 'Best team season (power score)', rows: top(done, r => r.score).map(r => teamRow(r, f1(r.score), `${r.w}-${r.l}${r.result ? ` · ${r.result}` : ''}`)) },
    { id: 's-ppg', title: 'Highest PPG', rows: top(done, r => r.ppg).map(r => teamRow(r, f1(r.ppg), `${r.w}-${r.l} · ${r.ppgVs > 0 ? '+' : ''}${f1(r.ppgVs)}% vs league`)) },
    { id: 's-rec', title: 'Best record', rows: top(done, r => (r.w / Math.max(1, r.w + r.l)) * 1000 + r.ppg).map(r => teamRow(r, `${r.w}-${r.l}`, `${f1(r.ppg)} PPG`)) },
    { id: 's-worst', title: 'Worst team season (power score)', rows: top(done, r => r.score, 20, true).map(r => teamRow(r, f1(r.score), `${r.w}-${r.l}${r.result ? ` · ${r.result}` : ''}`)) },
    ...POS.map(pos => ({ id: `s-${pos}`, title: `Best fantasy season · ${pos}`, note: 'points while on a roster', rows: top(pSeasons.filter(x => x.pos === pos), x => x.pts).map(sRow) })),
  ] })
  return sections
}
