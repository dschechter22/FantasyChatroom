// Weekly-lineup history (regular season) built from an ESPN export by
// scripts/build-lineup-history.mjs and served from public/data. Rows are one
// player on one manager's team in one season. The season in progress comes
// from the database (lib/lineupLive).
import { loadLiveLineups } from './lineupLive'

let cache = null

export function loadLineupHistory() {
  if (!cache) {
    cache = fetch('/data/lineup-history.json')
      .then(r => (r.ok ? r.json() : null))
      .then(async d => {
        if (!d) return { seasons: [], rows: [] }
        const rows = d.rows.map(r => Object.fromEntries(d.cols.map((c, i) => [c, r[i]])))
        const live = await loadLiveLineups(Math.max(...d.seasons))
        if (!live) return { seasons: d.seasons, rows }
        return { seasons: [...d.seasons, ...live.seasons], rows: [...rows, ...live.historyRows] }
      })
      .catch(() => { cache = null; return { seasons: [], rows: [] } })
  }
  return cache
}

// Loose name match between the lineup export and draft picks
// ("Todd Gurley II" vs "Todd Gurley", "J.K. Dobbins" vs "JK Dobbins").
export const normName = n => String(n || '').toLowerCase().replace(/[.']/g, '')
  .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/\s+/g, ' ').trim()
