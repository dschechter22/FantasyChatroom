// Builds public/data/lineup-history.json from an ESPN weekly-lineup export
// (one row per player per team per week: Season, NFL Week, Game Type, Team ID,
// Team Week Score, Lineup Slot, Starter, Player, Position, NFL Team, Fantasy
// Points, Projected Points, ...).
//
// Usage:
//   NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
//     node scripts/build-lineup-history.mjs path/to/lineups.csv
//
// Each ESPN team-season is matched to the league's own team row by its
// regular-season points (which must agree to the cent), so the output carries
// the site's manager name rather than ESPN owner names. Only regular-season
// weeks are kept, aggregated per player per team-season.
import fs from 'node:fs'
import path from 'node:path'

const LEAGUE_ID = 'f35680a1-3392-47e5-abf2-0e81ae662f88'
const file = process.argv[2]
if (!file) { console.error('usage: node scripts/build-lineup-history.mjs lineups.csv'); process.exit(1) }
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
if (!url || !key) { console.error('set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY'); process.exit(1) }

// Minimal CSV parser (handles quoted fields with commas / doubled quotes)
function parseCsv(text) {
  const rows = []
  let row = [], cur = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++ }
      else if (c === '"') q = false
      else cur += c
    } else if (c === '"') q = true
    else if (c === ',') { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cur); cur = ''
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
    } else cur += c
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row) }
  const [head, ...body] = rows
  const h = head.map(x => x.replace(/^﻿/, '').trim())
  return body.map(r => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ''])))
}

const rows = parseCsv(fs.readFileSync(file, 'utf8')).filter(r => r['Game Type'] === 'REGULAR')
const num = v => (v === '' || v == null ? 0 : Number(v))

const res = await fetch(`${url}/rest/v1/teams?select=id,points_for,season:season_id(year),manager:manager_id(name)&league_id=eq.${LEAGUE_ID}`, {
  headers: { apikey: key, Authorization: `Bearer ${key}` },
})
const teams = await res.json()

// team-season regular-season points from the export
const weekScore = new Map()
rows.forEach(r => weekScore.set(`${r.Season}|${r['Team ID']}|${r['NFL Week']}`, num(r['Team Week Score'])))
const pf = {}
weekScore.forEach((s, k) => { const [y, t] = k.split('|'); pf[`${y}|${t}`] = (pf[`${y}|${t}`] || 0) + s })

const mgrOf = {}
Object.entries(pf).forEach(([k, p]) => {
  const y = Number(k.split('|')[0])
  const cands = teams.filter(t => t.season?.year === y)
  const best = cands.sort((a, b) => Math.abs(a.points_for - p) - Math.abs(b.points_for - p))[0]
  if (!best || Math.abs(best.points_for - p) > 0.05) throw new Error(`No team matches ${k} (${p.toFixed(2)} pts)`)
  mgrOf[k] = best.manager.name
})

const agg = new Map()
rows.forEach(r => {
  const tk = `${r.Season}|${r['Team ID']}`
  const k = `${tk}|${r.Player}`
  if (!agg.has(k)) agg.set(k, { y: Number(r.Season), m: mgrOf[tk], p: r.Player, pos: r.Position, nfl: r['NFL Team'], sp: 0, st: 0, bp: 0, wk: 0, proj: 0 })
  const a = agg.get(k)
  const pts = num(r['Fantasy Points'])
  a.wk++
  if (r.Starter === 'Yes') { a.sp += pts; a.st++; a.proj += num(r['Projected Points']) }
  else a.bp += pts
})

const round = v => Math.round(v * 100) / 100
const out = {
  source: 'ESPN weekly lineups, regular season only',
  seasons: [...new Set(rows.map(r => Number(r.Season)))].sort(),
  // [year, manager, player, position, nflTeam, startedPts, starts, benchPts, weeksRostered, startedProj]
  cols: ['year', 'manager', 'player', 'pos', 'nfl', 'startedPts', 'starts', 'benchPts', 'weeks', 'startedProj'],
  rows: [...agg.values()].map(a => [a.y, a.m, a.p, a.pos, a.nfl, round(a.sp), a.st, round(a.bp), a.wk, round(a.proj)]),
}
const dest = path.join(process.cwd(), 'public', 'data', 'lineup-history.json')
fs.mkdirSync(path.dirname(dest), { recursive: true })
fs.writeFileSync(dest, JSON.stringify(out))
console.log(`wrote ${out.rows.length} player-team-seasons for ${out.seasons.join(', ')} to ${dest}`)
