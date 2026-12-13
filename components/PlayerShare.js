'use client'
import { useMemo } from 'react'

const isPlayed = m => m.home_score != null && m.away_score != null && (m.home_score > 0 || m.away_score > 0)
const ordinal = n => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}
const signed = v => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`

// One row per player per fantasy team-season, with the share of that team's
// scoring the player accounts for.
//
// Current season: exact. The weekly sync records, per week, whether the
// player was started and for which team, so share = points scored while
// started for the team / the team's regular-season points.
//
// Past seasons: estimated. Only the player's full NFL-season totals exist
// (and the roster is the end-of-season roster), so share = player PPG /
// team PPG. It counts weeks the player sat on a bench or on another roster.
export function playerSeasons(entries, rows, matchups, currentYear) {
  const rowById = Object.fromEntries(rows.map(r => [r.id, r]))

  // team id -> {week: score} for played regular-season weeks
  const weekly = {}
  matchups.forEach(m => {
    if (m.is_playoff || !isPlayed(m)) return
    const add = (id, s) => { if (id) (weekly[id] ||= {})[m.week] = s }
    add(m.home_team?.id ?? m.home_team_id, m.home_score)
    add(m.away_team?.id ?? m.away_team_id, m.away_score)
  })

  const out = new Map()
  entries.forEach(e => {
    const p = e.player
    if (!p?.name) return
    const pid = e.player_id || p.name
    const home = rowById[e.team_id]
    if (!home) return

    if (home.year === currentYear) {
      const st = e.stats || {}
      Object.entries(st.started || {}).forEach(([wk, on]) => {
        const tid = st.teamId?.[wk]
        const pts = st.actual?.[wk]
        const teamWeeks = weekly[tid]
        if (!on || pts == null || !teamWeeks || teamWeeks[wk] == null) return
        const key = `${pid}|${tid}`
        if (!out.has(key)) out.set(key, { key, pid, name: p.name, pos: p.position, teamId: tid, exact: true, weeks: {} })
        out.get(key).weeks[wk] = pts
      })
      return
    }

    if (e.avg_pts == null || !home.ppg) return
    const key = `${pid}|${e.team_id}`
    if (out.has(key)) return
    out.set(key, {
      key, pid, name: p.name, pos: p.position, teamId: e.team_id, exact: false,
      ppg: e.avg_pts, total: e.fpts, share: e.avg_pts / home.ppg * 100,
    })
  })

  const list = []
  out.forEach(x => {
    const row = rowById[x.teamId]
    if (!row) return
    if (x.exact) {
      const teamWeeks = weekly[x.teamId] || {}
      const teamPts = Object.values(teamWeeks).reduce((a, b) => a + b, 0)
      const pts = Object.values(x.weeks).reduce((a, b) => a + b, 0)
      const starts = Object.keys(x.weeks).length
      if (!teamPts) return
      list.push({ ...x, total: pts, starts, ppg: starts ? pts / starts : 0, share: pts / teamPts * 100, row })
    } else {
      list.push({ ...x, row })
    }
  })
  return list
}

function Stat({ label, value, sub, text, muted, border, wide }) {
  return (
    <div style={{ padding: '10px 12px', border: `1px solid ${border}`, minWidth: 0, gridColumn: wide ? '1 / -1' : undefined }}>
      <p style={{ fontSize: '9px', letterSpacing: '0.18em', textTransform: 'uppercase', color: muted, marginBottom: '4px' }}>{label}</p>
      <p style={{ fontSize: '17px', color: text, fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>{value}</p>
      {sub && <p style={{ fontSize: '10px', color: muted, marginTop: '2px' }}>{sub}</p>}
    </div>
  )
}

export default function PlayerShare({
  seasons, teams, query, setQuery, playerId, setPlayerId,
  colorOf, d, text, muted, border, effectiveMobile,
}) {
  const teamById = useMemo(() => Object.fromEntries(teams.map(t => [t.id, t])), [teams])

  // Every player, with their best share, for search and the default leaderboard
  const players = useMemo(() => {
    const m = new Map()
    seasons.forEach(s => {
      const cur = m.get(s.pid)
      if (!cur) m.set(s.pid, { pid: s.pid, name: s.name, pos: s.pos, best: s.share, n: 1 })
      else { cur.best = Math.max(cur.best, s.share); cur.n++ }
    })
    return [...m.values()].sort((a, b) => b.best - a.best)
  }, [seasons])

  // Rank each estimated share among past seasons; exact shares among this season's
  const rankOf = useMemo(() => {
    const r = {}
    ;[true, false].forEach(ex => {
      seasons.filter(s => s.exact === ex).sort((a, b) => b.share - a.share).forEach((s, i, arr) => { r[s.key] = [i + 1, arr.length] })
    })
    return r
  }, [seasons])

  const q = query.trim().toLowerCase()
  const matches = q ? players.filter(p => p.name.toLowerCase().includes(q)).slice(0, 8) : []
  const selected = playerId != null ? players.find(p => p.pid === playerId) : null
  const picked = selected
    ? seasons.filter(s => s.pid === playerId).sort((a, b) => b.row.year - a.row.year || b.share - a.share)
    : []

  const maxShare = Math.max(30, ...seasons.map(s => s.share))
  const barTrack = d ? 'rgba(255,255,255,0.07)' : 'rgba(13,33,82,0.08)'
  const inputStyle = {
    background: 'transparent', border: `1px solid ${border}`, color: text,
    padding: '8px 12px', fontSize: '13px', fontFamily: "'Inter', sans-serif", outline: 'none',
    width: effectiveMobile ? '100%' : '320px',
  }
  const chip = active => ({
    padding: '4px 10px', fontSize: '11px', cursor: 'pointer', fontFamily: "'Inter', sans-serif",
    background: active ? (d ? '#3a4356' : '#fff') : 'none', border: `1px solid ${border}`, color: text,
  })

  const ShareBar = ({ s, onClick }) => (
    <div onClick={onClick} style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : '230px 1fr 56px', gap: effectiveMobile ? '4px' : '12px', alignItems: 'center', padding: '6px 0', cursor: onClick ? 'pointer' : 'default' }}>
      <div style={{ fontSize: '12px', color: text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {s.name} <span style={{ color: muted }}>· {s.pos} · {s.row.year} {s.row.name}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <div style={{ flex: 1, height: 12, background: barTrack, borderRadius: 2 }}>
          <div style={{ width: `${Math.min(100, s.share / maxShare * 100)}%`, height: '100%', background: colorOf(s.row.slug), borderRadius: '0 4px 4px 0' }} />
        </div>
        {effectiveMobile && <span style={{ fontSize: '12px', color: text, fontVariantNumeric: 'tabular-nums', width: 48, textAlign: 'right' }}>{s.share.toFixed(1)}%</span>}
      </div>
      {!effectiveMobile && <div style={{ fontSize: '12px', color: text, fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{s.share.toFixed(1)}%</div>}
    </div>
  )

  return (
    <div>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '10px' }}>
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search any player who has been on a roster…"
          style={inputStyle}
        />
        {selected && <button onClick={() => { setPlayerId(null); setQuery('') }} style={chip(false)}>Clear</button>}
      </div>
      {matches.length > 0 && (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '16px' }}>
          {matches.map(p => (
            <button key={p.pid} onClick={() => { setPlayerId(p.pid); setQuery('') }} style={chip(p.pid === playerId)}>
              {p.name} <span style={{ color: muted }}>{p.pos} · {p.n} season{p.n > 1 ? 's' : ''}</span>
            </button>
          ))}
        </div>
      )}
      {q && matches.length === 0 && <p style={{ fontSize: '12px', color: muted, marginBottom: '16px' }}>No player matches “{query}”.</p>}

      {!selected && (
        <>
          <p style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, margin: '8px 0 6px' }}>
            Biggest one-player shares · tap one to open it
          </p>
          {[...seasons].sort((a, b) => b.share - a.share).slice(0, 12).map(s => (
            <ShareBar key={s.key} s={s} onClick={() => setPlayerId(s.pid)} />
          ))}
        </>
      )}

      {selected && (
        <>
          <p style={{ fontFamily: "'Playfair Display', serif", fontSize: '26px', color: text, margin: '8px 0 2px' }}>{selected.name}</p>
          <p style={{ fontSize: '12px', color: muted, marginBottom: '18px' }}>{selected.pos} · on a league roster in {picked.length} team-season{picked.length > 1 ? 's' : ''}</p>
          {picked.map(s => {
            const r = s.row
            const t = teamById[s.teamId] || {}
            const [rk, of] = rankOf[s.key] || []
            const finish = r.current && t.final_standing == null
              ? `${r.w}-${r.l}`
              : `${t.final_standing ? ordinal(t.final_standing) : '—'}`
            const finishSub = r.current && t.final_standing == null
              ? 'season in progress'
              : `${r.w}-${r.l}${r.result ? ` · ${r.result}` : ''}`
            return (
              <div key={s.key} style={{ borderLeft: `3px solid ${colorOf(r.slug)}`, paddingLeft: '14px', marginBottom: '26px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                  <p style={{ fontSize: '14px', color: text }}>
                    {r.year} · <span style={{ fontWeight: 600 }}>{r.name}</span>{r.champ ? ' 🏆' : ''}
                  </p>
                  <p style={{ fontSize: '11px', color: muted }}>
                    {s.exact
                      ? `${s.total.toFixed(1)} pts in ${s.starts} start${s.starts === 1 ? '' : 's'} (${s.ppg.toFixed(1)}/start)`
                      : `${s.ppg.toFixed(1)} PPG vs. team ${r.ppg.toFixed(1)} PPG`}
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '6px' }}>
                  <div style={{ flex: 1, height: 16, background: barTrack, borderRadius: 2 }}>
                    <div style={{ width: `${Math.min(100, s.share / maxShare * 100)}%`, height: '100%', background: colorOf(r.slug), borderRadius: '0 4px 4px 0' }} />
                  </div>
                  <p style={{ fontSize: '22px', color: text, fontVariantNumeric: 'tabular-nums', minWidth: 70, textAlign: 'right' }}>{s.share.toFixed(1)}%</p>
                </div>
                <p style={{ fontSize: '11px', color: muted, marginBottom: '12px' }}>
                  {s.exact ? 'of the team’s regular-season points, counting only weeks the player was started' : 'estimated share of a typical week’s team score'}
                  {rk ? ` · #${rk} of ${of} ${s.exact ? 'this season' : 'past player-seasons'}` : ''}
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? 'repeat(2, 1fr)' : 'repeat(5, 1fr)', gap: '8px' }}>
                  <Stat label="Finish" value={finish} sub={finishSub} text={text} muted={muted} border={border} />
                  <Stat label="Power score" value={r.score.toFixed(1)} sub={`#${r.rank} of ${r.of} all-time`} text={text} muted={muted} border={border} />
                  <Stat label="PPG vs league" value={signed(r.ppgVs)} sub={`${r.ppg.toFixed(1)} vs ${r.lgPpg.toFixed(1)}`} text={text} muted={muted} border={border} />
                  <Stat label="All-play" value={`${r.ap.toFixed(1)}%`} sub="share of weekly opponents outscored" text={text} muted={muted} border={border} />
                  <Stat label="Median vs league" value={signed(r.medVs)} sub={`${r.median.toFixed(1)} vs ${r.lgMed.toFixed(1)}`} text={text} muted={muted} border={border} wide={effectiveMobile} />
                </div>
              </div>
            )
          })}
        </>
      )}

      <p style={{ fontSize: '11px', color: muted, marginTop: '14px', lineHeight: 1.5 }}>
        How share is measured: this season it is exact (points a player scored while started for that team ÷ the team&apos;s regular-season points).
        Past seasons only store each player&apos;s full NFL-season average and end-of-season rosters, so those shares are estimates
        (player PPG ÷ team PPG). They include weeks on the bench or on another roster, so treat them as a guide to how much a player carried a team, not an exact split.
      </p>
    </div>
  )
}
