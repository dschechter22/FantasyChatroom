// Season-to-date fantasy points for every player who has scored this season,
// rostered or not, in this league's scoring, straight from ESPN's player pool.
// The draft grades need it: a drafted player who was later cut still counts
// against the pick, and our database only has the weeks a player sat on a
// roster. Cached for ten minutes; callers fall back to roster totals if it fails.
import { espnHeaders, LEAGUE_ID } from '../../../lib/espnFantasy'

export const dynamic = 'force-dynamic'
const SEASON_YEAR = 2026
const POS = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST' }

export async function GET() {
  try {
    const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${SEASON_YEAR}/segments/0/leagues/${LEAGUE_ID}?view=kona_player_info`
    const filter = {
      players: {
        filterStatus: { value: ['FREEAGENT', 'WAIVERS', 'ONTEAM'] },
        filterSlotIds: { value: [0, 2, 4, 6] },
        limit: 700,
        sortAppliedStatTotal: { sortAsc: false, sortPriority: 1, value: `00${SEASON_YEAR}` },
      },
    }
    const res = await fetch(url, { headers: { ...espnHeaders(null), 'X-Fantasy-Filter': JSON.stringify(filter) }, cache: 'no-store' })
    if (!res.ok) throw new Error(`ESPN returned HTTP ${res.status}`)
    const data = await res.json()
    const players = []
    for (const row of data.players || []) {
      const p = row.player || row.playerPoolEntry?.player
      if (!p?.fullName) continue
      const line = (p.stats || []).find(s => s.id === `00${SEASON_YEAR}` && s.statSourceId === 0 && s.statSplitTypeId === 0)
      if (!line || line.appliedTotal == null) continue
      players.push({ name: p.fullName, pos: POS[p.defaultPositionId] || null, total: line.appliedTotal })
    }
    return Response.json({ season: SEASON_YEAR, players }, { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=600' } })
  } catch (e) {
    return Response.json({ season: SEASON_YEAR, players: [], error: e.message }, { status: 200 })
  }
}
