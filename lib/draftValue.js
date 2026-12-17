// Draft pick value, shared by the Drafts page and the report cards so both
// grade a draft the same way.
//
// A skill-position pick's value is the points he scored minus what was
// expected from that spot: the points of whoever finished at his draft rank
// at his position (3rd QB taken is expected to score like the 3rd-best QB
// drafted that year). Pools are capped at the top 70 RB/WR and top 32 QB/TE.
// A pick with no points on file scored nothing and counts as -expected.
// valueScore is that value as a z-score across every pick in league history,
// and a draft's grade is the average valueScore of its picks.
//
// Finished seasons use the static Pro Football Reference totals
// (lib/fptsStatic.js). The season in progress uses ESPN's season-to-date
// totals (loadSeasonPoints) so a mid-season draft grade means something.
import { FPTS_STATIC } from './fptsStatic'
import { supabase, fetchAll } from './supabase'

export const SKILL_POS = ['QB', 'RB', 'WR', 'TE']
const CAP = { QB: 32, RB: 70, WR: 70, TE: 32 }

export const normName = s => (s || '')
  .toLowerCase()
  .replace(/['.,-]/g, '')
  .replace(/\b(jr|sr|ii|iii|iv)\b/g, '')
  .replace(/\s+/g, ' ')
  .trim()

/** Points for a skill-position pick: static file, else this season's live totals. */
export function pickFpts(p, live) {
  const k = normName(p.player_name)
  return FPTS_STATIC[`${k}_${p.season}`] ?? (live && live.season === p.season ? live.points[k] ?? null : null)
}

/**
 * picks: [{ season, round, overall_pick, position, player_name, fpts, playerId? }]
 * Returns the same picks with rawValue, expectedFpts, fptsRank, draftPosRank, valueScore.
 */
export function valuePicks(picks) {
  if (!picks.length) return []
  const seasons = [...new Set(picks.map(p => p.season))]
  const keyOf = p => p.playerId ?? `_n_${normName(p.player_name)}`
  const fptsByRankArr = {}
  const fptsRankById = {}
  const draftRankMap = {}
  seasons.forEach(yr => {
    SKILL_POS.forEach(pos => {
      const sp = picks.filter(p => p.season === yr && p.position === pos)
      ;[...sp].sort((a, b) => a.overall_pick - b.overall_pick).forEach((p, i) => { draftRankMap[`${p.overall_pick}_${yr}`] = i + 1 })
      const pool = sp.filter(p => p.fpts != null).sort((a, b) => b.fpts - a.fpts).slice(0, CAP[pos])
      fptsByRankArr[`${yr}_${pos}`] = pool.map(p => p.fpts)
      const rankById = {}
      pool.forEach((p, i) => { rankById[keyOf(p)] = i + 1 })
      fptsRankById[`${yr}_${pos}`] = rankById
    })
  })

  const withRaw = picks.map(p => {
    if (!SKILL_POS.includes(p.position)) return { ...p, valueScore: null, rawValue: null, fptsRank: null, draftPosRank: null }
    const pool = fptsByRankArr[`${p.season}_${p.position}`] || []
    const draftPosRank = draftRankMap[`${p.overall_pick}_${p.season}`]
    if (!draftPosRank || !pool.length) return { ...p, valueScore: null, rawValue: null, fptsRank: null, draftPosRank: draftPosRank ?? null }
    const expectedFpts = pool[Math.min(draftPosRank, pool.length) - 1]
    const fptsRank = fptsRankById[`${p.season}_${p.position}`]?.[keyOf(p)] ?? (p.fpts != null ? pool.length + 1 : null)
    if (p.fpts == null) return { ...p, rawValue: -expectedFpts, expectedFpts, fptsRank: pool.length + 1, draftPosRank }
    return { ...p, rawValue: p.fpts - expectedFpts, expectedFpts, fptsRank, draftPosRank }
  })

  const allRaw = withRaw.filter(p => p.rawValue != null).map(p => p.rawValue)
  if (!allRaw.length) return withRaw
  const mean = allRaw.reduce((s, v) => s + v, 0) / allRaw.length
  const sd = Math.sqrt(allRaw.reduce((s, v) => s + (v - mean) ** 2, 0) / allRaw.length)
  return withRaw.map(p => (p.rawValue != null ? { ...p, valueScore: sd > 0 ? (p.rawValue - mean) / sd : 0 } : p))
}

/** A draft's letter from its average valueScore (the Drafts page scale). */
export function draftLetter(v) {
  if (v == null) return null
  if (v > 0.6) return 'A+'
  if (v > 0.45) return 'A'
  if (v > 0.35) return 'A-'
  if (v > 0.25) return 'B+'
  if (v > 0.15) return 'B'
  if (v > 0.05) return 'B-'
  if (v > 0) return 'C+'
  if (v > -0.05) return 'C'
  if (v > -0.15) return 'C-'
  if (v > -0.25) return 'D+'
  if (v > -0.35) return 'D'
  if (v > -0.4) return 'D-'
  return 'F'
}

// Season-to-date points for the season in progress: ESPN's player pool (every
// player, rostered or not), topped up with what our roster rows logged in case
// ESPN is unreachable or leaves someone out. Keyed by normName.
let livePromise = null
export function loadSeasonPoints() {
  if (!livePromise) {
    livePromise = (async () => {
      const [espn, seasonRow] = await Promise.all([
        fetch('/api/season-points').then(r => (r.ok ? r.json() : null)).catch(() => null),
        supabase.from('seasons').select('id, year').order('year', { ascending: false }).limit(1).single(),
      ])
      const season = espn?.season ?? seasonRow.data?.year ?? null
      const points = {}
      ;(espn?.players || []).forEach(p => { points[normName(p.name)] = p.total })
      if (seasonRow.data?.year === season) {
        const { data: teams } = await supabase.from('teams').select('id').eq('season_id', seasonRow.data.id)
        const ids = (teams || []).map(t => t.id)
        if (ids.length) {
          const { data: entries } = await fetchAll(() => supabase.from('roster_entries').select('player_id, stats, player:player_id(name)').in('team_id', ids))
          const logged = {}
          const seen = new Set()
          ;(entries || []).forEach(e => {
            const k = normName(e.player?.name)
            Object.entries(e.stats?.actual || {}).forEach(([wk, v]) => {
              const id = `${e.player_id}|${wk}`
              if (seen.has(id) || v == null) return
              seen.add(id)
              logged[k] = (logged[k] || 0) + (Number(v) || 0)
            })
          })
          Object.entries(logged).forEach(([k, v]) => { if (points[k] == null || v > points[k]) points[k] = v })
        }
      }
      return { season, points }
    })().catch(() => { livePromise = null; return { season: null, points: {} } })
  }
  return livePromise
}
