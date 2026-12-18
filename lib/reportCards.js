// Season report cards: one card per manager per season, five subjects and a GPA.
//
//   Outcome   where the season ended: final place (1st A+ ... 10th F). A season
//             still in progress is graded on where the team stands now: teams
//             still alive in the playoffs first, then those knocked out, then
//             the rest, each group by seed.
//   Power     the power score (lib/powerScore.js) on the all-time scale, where
//             50 is an average team-season and 15 points is one standard
//             deviation. Its three inputs (PPG, median, all-play) are listed.
//   Draft     the Drafts page grade: average value of the picks against their
//             draft slot (lib/draftValue.js).
//   Lineups   correct start %: points scored / best possible lineup, averaged
//             over the regular-season weeks (2019 on), on the league curve.
//   Moves     net value of pickups, trades and drops (lib/moveGrades.js), on
//             the league curve. Seasons with a transaction log only.
//
// Curve grades turn a team's z-score within its season into a letter. The GPA
// is the plain average of the subjects a season has data for.

import { buildPowerIndex } from './powerScore'
import { sortStandings } from './tiebreak'
import { playoffFormat } from './playoffs'
import { bestLineup } from './lineupWeekly'
import { draftLetter } from './draftValue'
import { curveLetter, gpaLetter, GPA } from './grades'

export { curveLetter, gpaLetter, GPA }

export const SUBJECTS = [
  ['outcome', 'Outcome'],
  ['power', 'Power'],
  ['draft', 'Draft'],
  ['lineup', 'Lineups'],
  ['moves', 'Moves'],
]
const PLACE_LETTER = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C', 'C-', 'D', 'F']

const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0)
const zs = vals => {
  const v = vals.filter(x => x != null)
  const m = mean(v)
  const sd = Math.sqrt(mean(v.map(x => (x - m) ** 2))) || 1
  return vals.map(x => (x == null ? null : (x - m) / sd))
}
const isPlayed = m => m.home_score != null && m.away_score != null && (m.home_score > 0 || m.away_score > 0)
export const ordinal = n => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1) && n % 10] || 'th'}`
const rankIn = (vals, v) => vals.filter(x => x > v).length + 1

/**
 * year: the season to grade.
 * teams: every team row in league history ({ id, season_id, team_name, wins, losses,
 *   final_standing, playoff_result, season: { year }, manager: { name } }).
 * matchups: every matchup row ({ week, home_score, away_score, is_playoff,
 *   is_consolation, is_mol_bowl, home_team_id, away_team_id }).
 * lw: expanded lineup data (lib/lineupWeekly) or null.
 * picks: every draft pick run through valuePicks (lib/draftValue).
 * moveCards: gradeMoves(...).cards for this season, or null.
 */
export function buildReportCards({ year, teams, matchups, lw, picks, moveCards }) {
  const season = teams.filter(t => t.season?.year === year)
  if (!season.length) return { cards: [], final: false, has: {} }
  const ids = new Set(season.map(t => t.id))
  const regAll = matchups.filter(m => !m.is_playoff && isPlayed(m))
  const reg = regAll.filter(m => ids.has(m.home_team_id))
  const po = matchups.filter(m => m.is_playoff && isPlayed(m) && ids.has(m.home_team_id))
  const maxYear = Math.max(...teams.map(t => t.season?.year || 0))
  const final = year < maxYear || season.some(t => t.playoff_result === 'Champion')
  const name = t => t.manager?.name || t.team_name || '?'

  // regular-season records from the games, then seeds
  const rec = Object.fromEntries(season.map(t => [t.id, { id: t.id, wins: 0, losses: 0, ties: 0, pf: 0 }]))
  reg.forEach(m => {
    const h = rec[m.home_team_id], a = rec[m.away_team_id]
    if (!h || !a) return
    h.pf += m.home_score; a.pf += m.away_score
    if (m.home_score > m.away_score) { h.wins++; a.losses++ } else if (m.away_score > m.home_score) { a.wins++; h.losses++ } else { h.ties++; a.ties++ }
  })
  const seeds = sortStandings(Object.values(rec), reg).map(r => r.id)
  const seedOf = Object.fromEntries(seeds.map((id, i) => [id, i + 1]))
  const { spots } = playoffFormat(year)

  // ---- Outcome
  const lostBracket = new Set()
  po.filter(m => !m.is_consolation && !m.is_mol_bowl).forEach(m => {
    if (m.home_score === m.away_score) return
    lostBracket.add(m.home_score > m.away_score ? m.away_team_id : m.home_team_id)
  })
  const outcome = {}
  if (final) {
    season.forEach(t => {
      const place = t.final_standing ?? seedOf[t.id]
      outcome[t.id] = { place, letter: PLACE_LETTER[Math.min(place, PLACE_LETTER.length) - 1] || 'F', headline: t.playoff_result || `${ordinal(place)} place` }
    })
  } else {
    const group = id => (seedOf[id] > spots ? 2 : lostBracket.has(id) ? 1 : 0)
    const order = [...seeds].sort((a, b) => group(a) - group(b) || seedOf[a] - seedOf[b])
    order.forEach((id, i) => {
      const g = group(id)
      const status = g === 0 ? (po.length ? 'still alive' : 'in playoff position') : g === 1 ? 'knocked out' : 'missed the playoffs'
      outcome[id] = { place: i + 1, letter: PLACE_LETTER[i] || 'F', headline: `${ordinal(seedOf[id])} seed, ${status}`, provisional: true }
    })
  }

  // ---- Power (inputs from the regular season, scored on the all-time scale)
  const pw = buildPowerIndex(regAll, teams)
  const pd = Object.fromEntries(season.map(t => [t.id, pw.details[t.id] || null]))
  const field = k => season.map(t => pd[t.id]?.[k]).filter(v => v != null)

  // ---- Lineups
  const lineup = {}
  if (lw && lw.seasons.includes(year)) {
    const per = {}
    lw.games.filter(g => g.year === year && g.type === 'REGULAR').forEach(g => g.weeks.forEach(w => {
      const best = bestLineup(w.players, lw.slots[year]).pts
      if (!(best > 0) || w.score > best * 1.05) return
      const x = (per[g.mgr] ||= { pcts: [], left: 0, weeks: 0, lostOnBench: 0, perfect: 0 })
      x.pcts.push(Math.min(100, (w.score / best) * 100))
      x.left += Math.max(0, best - w.score); x.weeks++
      if (w.score >= best - 0.01) x.perfect++
      if (g.result === 0 && w.oppScore != null && best > w.oppScore) x.lostOnBench++
    }))
    season.forEach(t => {
      const x = per[name(t)]
      if (x?.weeks) lineup[t.id] = { pct: mean(x.pcts), leftPerWk: x.left / x.weeks, weeks: x.weeks, perfect: x.perfect, lostOnBench: x.lostOnBench }
    })
  }
  const lineupZ = zs(season.map(t => lineup[t.id]?.pct ?? null))

  // ---- Draft
  // Drafts store some co-managed teams by the first name only ("JM" for
  // JM/Cameron), so fall back to the part before the slash when the full name
  // has no picks that year.
  const norm = s => (s || '').toLowerCase().trim()
  const yearPicks = picks.filter(p => p.season === year)
  const draftPicksOf = mgr => {
    const full = yearPicks.filter(p => norm(p.manager_name) === norm(mgr))
    if (full.length) return full
    const first = norm(mgr.split('/')[0])
    return yearPicks.filter(p => norm(p.manager_name) === first || norm((p.manager_name || '').split('/')[0]) === first)
  }
  const draft = {}
  season.forEach(t => {
    const mine = draftPicksOf(name(t))
    const graded = mine.filter(p => p.valueScore != null)
    if (!graded.length) return
    const avg = mean(graded.map(p => p.valueScore))
    const byVal = [...graded].sort((a, b) => b.rawValue - a.rawValue)
    draft[t.id] = {
      avg, letter: draftLetter(avg), picks: mine.length, graded: graded.length,
      beat: graded.filter(p => p.rawValue > 0).length,
      net: graded.reduce((s, p) => s + p.rawValue, 0),
      best: byVal[0], worst: byVal[byVal.length - 1],
      first: [...mine].sort((a, b) => a.overall_pick - b.overall_pick)[0] || null,
    }
  })
  const draftAvgs = season.map(t => draft[t.id]?.avg).filter(v => v != null)

  // ---- Moves
  const moves = {}
  ;(moveCards || []).forEach(c => { if (ids.has(c.teamId)) moves[c.teamId] = c })
  const hasMoves = !!moveCards?.some(c => c.adds || c.trades || c.regret)

  const cards = season.map((t, i) => {
    const r = rec[t.id]
    const subj = {}
    const o = outcome[t.id]
    const d = pd[t.id]
    subj.outcome = {
      letter: o.letter, headline: o.headline, provisional: !!o.provisional,
      lines: [
        `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ''}, ${ordinal(seedOf[t.id])} seed`,
        d ? `All-play says ${(d.allPlay * d.games).toFixed(1)} wins; ${r.wins - d.allPlay * d.games >= 0 ? 'lucky by' : 'unlucky by'} ${Math.abs(r.wins - d.allPlay * d.games).toFixed(1)}` : null,
      ].filter(Boolean),
    }
    if (d) {
      const ppgRank = rankIn(field('ppg'), d.ppg), medRank = rankIn(field('median'), d.median), apRank = rankIn(field('allPlay'), d.allPlay)
      const pct = v => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`
      subj.power = {
        letter: curveLetter((d.score - 50) / 15), score: d.score,
        headline: `${d.score.toFixed(1)} power score, ${ordinal(rankIn(field('score'), d.score))} in the league`,
        lines: [
          `PPG ${d.ppg.toFixed(1)} (${pct(d.ppgVsLeague)} vs league, ${ordinal(ppgRank)})`,
          `Median ${d.median.toFixed(1)} (${pct(d.medianVsLeague)}, ${ordinal(medRank)})`,
          `All-play ${(d.allPlay * 100).toFixed(1)}% (${ordinal(apRank)})`,
          `${ordinal(d.rank)} of ${d.of} team-seasons all time`,
        ],
        metrics: { ppg: d.ppg, ppgRank, median: d.median, medRank, allPlay: d.allPlay, apRank },
      }
    }
    const dr = draft[t.id]
    if (dr) {
      const signed = v => `${v >= 0 ? '+' : ''}${v.toFixed(0)}`
      subj.draft = {
        letter: dr.letter, avg: dr.avg,
        headline: `${dr.beat} of ${dr.graded} picks beat their slot, ${ordinal(rankIn(draftAvgs, dr.avg))} in the league`,
        lines: [
          dr.best && `Best: ${dr.best.player_name} (Rd ${dr.best.round}), ${signed(dr.best.rawValue)} pts over slot`,
          dr.worst && dr.worst !== dr.best && `Worst: ${dr.worst.player_name} (Rd ${dr.worst.round}), ${signed(dr.worst.rawValue)} pts`,
          `${signed(dr.net)} pts over slot across skill picks`,
        ].filter(Boolean),
      }
    }
    const lu = lineup[t.id]
    if (lu) {
      subj.lineup = {
        letter: curveLetter(lineupZ[i]), pct: lu.pct,
        headline: `${lu.pct.toFixed(1)}% correct start, ${ordinal(rankIn(season.map(x => lineup[x.id]?.pct).filter(v => v != null), lu.pct))} in the league`,
        lines: [
          `${lu.leftPerWk.toFixed(1)} pts left on the bench per week`,
          `${lu.perfect} perfect lineup${lu.perfect === 1 ? '' : 's'} in ${lu.weeks} weeks`,
          lu.lostOnBench ? `${lu.lostOnBench} loss${lu.lostOnBench === 1 ? '' : 'es'} the best lineup would have won` : 'No losses the best lineup would have won',
        ],
      }
    }
    const mv = moves[t.id]
    if (mv && hasMoves) {
      const s1 = v => `${v >= 0 ? '+' : ''}${v.toFixed(1)}`
      subj.moves = {
        letter: curveLetter(mv.z), net: mv.net,
        headline: `${s1(mv.net)} net value, ${ordinal(rankIn(Object.values(moves).map(c => c.net), mv.net))} in the league`,
        lines: [
          `${mv.adds} pickup${mv.adds === 1 ? '' : 's'} worth ${s1(mv.pickupValue)}${mv.best ? `, best ${mv.best.player}` : ''}`,
          mv.trades ? `${mv.trades} trade${mv.trades === 1 ? '' : 's'}, ${s1(mv.tradeNet)}` : 'No trades',
          mv.regret ? `${mv.regret.toFixed(1)} lost to drops${mv.worstDrop?.regret ? `, worst ${mv.worstDrop.player}` : ''}` : 'No costly drops',
        ],
      }
    }
    const got = SUBJECTS.map(([k]) => subj[k]).filter(Boolean)
    const gpa = got.length ? mean(got.map(s => GPA[s.letter])) : null
    return {
      teamId: t.id, manager: name(t), teamName: t.team_name, seed: seedOf[t.id], place: o.place,
      record: `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ''}`,
      gpa, letter: gpa != null ? gpaLetter(gpa) : null, subjects: subj,
    }
  }).sort((a, b) => (b.gpa ?? -1) - (a.gpa ?? -1) || a.place - b.place)

  return {
    cards, final,
    has: { outcome: true, power: cards.some(c => c.subjects.power), draft: cards.some(c => c.subjects.draft), lineup: cards.some(c => c.subjects.lineup), moves: hasMoves },
  }
}
