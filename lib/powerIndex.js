// Loads every team-season once per page load and builds the league's power
// index (lib/powerScore.js). Kept apart from powerScore.js so the formula stays
// free of the database client (lib/predictions.js and the node scripts use it).
import { supabase, fetchAll, LEAGUE_ID } from './supabase'
import { buildPowerIndex } from './powerScore'

let indexPromise = null
export function loadPowerIndex() {
  if (!indexPromise) {
    indexPromise = Promise.all([
      fetchAll(() => supabase.from('teams').select('id, season_id').eq('league_id', LEAGUE_ID)),
      fetchAll(() => supabase.from('matchups')
        .select('week, home_score, away_score, is_playoff, home_team_id, away_team_id')
        .eq('league_id', LEAGUE_ID)
        .eq('is_playoff', false)),
    ]).then(([t, m]) => {
      if (t.error || m.error) throw t.error || m.error
      return buildPowerIndex(m.data || [], t.data || [])
    }).catch(err => { indexPromise = null; throw err })
  }
  return indexPromise
}
