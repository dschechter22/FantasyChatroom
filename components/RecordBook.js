'use client'
// Greatest Games and the Record Book (Graphs page tabs). Data: lib/records.js.
import { useState, useMemo } from 'react'
import { useDrill } from './DrillDown'
import { recordBook } from '../lib/records'

const FACTORS = [
  ['scoring', 'Scoring', '20% · Points by both teams vs. that season’s average game'],
  ['close', 'Closeness', '30% · Final margin; drops fast, so a 1-point game scores ~90 and a 10-point game ~35'],
  ['big', 'Big games', '20% · Starters with a top-10% day at their position that season (top 2% counts double). 2019 on.'],
  ['stakes', 'Stakes', '30% · Playoff round, or for the regular season: flip the result and replay the standings. Higher seeds are worth more, deciding both teams’ seasons beats deciding one, getting in beats knocking out, and early weeks count less'],
]

const sel = (text, border) => ({
  padding: '4px 8px', fontSize: '11px', fontFamily: "'Inter', sans-serif", background: 'none', color: text, border: `1px solid ${border}`,
})
const opt = { color: '#000' }

function Toggle({ value, onChange, options, text, muted, border, bg }) {
  return (
    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
      {options.map(([k, label]) => {
        const on = value === k
        return (
          <button key={k} onClick={() => onChange(k)} style={{
            padding: '4px 10px', fontSize: '11px', cursor: 'pointer', fontFamily: "'Inter', sans-serif",
            background: on ? text : 'none', border: `1px solid ${on ? text : border}`, color: on ? bg : muted,
          }}>{label}</button>
        )
      })}
    </div>
  )
}

export function GreatestGames({ games, managers, d, text, muted, border, bg, cardBg, gold, effectiveMobile }) {
  const drill = useDrill()
  const [kind, setKind] = useState('both')
  const [sort, setSort] = useState('score')
  const [year, setYear] = useState('all')
  const [mgr, setMgr] = useState('all')
  const [n, setN] = useState(25)
  if (!games?.length) return <p style={{ color: muted, fontSize: '12px' }}>Loading…</p>
  const years = [...new Set(games.map(g => g.year))].sort((a, b) => b - a)
  const val = g => (sort === 'score' ? g.score : g.f[sort] ?? -1)
  const list = games
    .filter(g => (kind === 'both' || g.kind === kind) && (year === 'all' || g.year === Number(year)) && (mgr === 'all' || g.w.mgr === mgr || g.l.mgr === mgr))
    .sort((a, b) => val(b) - val(a) || b.score - a.score)
  const label = { fontSize: '10px', letterSpacing: '0.25em', textTransform: 'uppercase', color: muted, margin: '0 0 6px' }
  const bar = (v, title) => (
    <div title={title} style={{ display: 'grid', gridTemplateColumns: '58px 1fr 22px', alignItems: 'center', gap: 6, fontSize: 10, color: muted }}>
      <span>{title}</span>
      <span style={{ height: 6, background: d ? 'rgba(255,255,255,0.08)' : 'rgba(13,33,82,0.08)', borderRadius: 3, overflow: 'hidden' }}>
        {v != null && <span style={{ display: 'block', height: '100%', width: `${v}%`, background: gold, opacity: 0.35 + 0.65 * v / 100 }} />}
      </span>
      <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{v == null ? '—' : Math.round(v)}</span>
    </div>
  )
  const open = g => g.w.tid && drill.open({ type: 'game', tid: g.w.tid, week: g.week, playoff: g.kind === 'po' })
  const per = g => (g.weeks.length > 1 ? ' (2 weeks)' : '')
  return (
    <div>
      <div style={{ display: 'flex', gap: effectiveMobile ? 14 : 28, flexWrap: 'wrap', marginBottom: 18 }}>
        <div>
          <p style={label}>Games</p>
          <Toggle value={kind} onChange={setKind} options={[['both', 'Both'], ['reg', 'Regular season'], ['po', 'Playoffs']]} text={text} muted={muted} border={border} bg={bg} />
        </div>
        <div>
          <p style={label}>Rank by</p>
          <Toggle value={sort} onChange={setSort} options={[['score', 'Overall'], ...FACTORS.map(([k, l]) => [k, l])]} text={text} muted={muted} border={border} bg={bg} />
        </div>
        <div>
          <p style={label}>Season · manager</p>
          <div style={{ display: 'flex', gap: 6 }}>
            <select value={year} onChange={e => setYear(e.target.value)} style={sel(text, border)}>
              <option value="all" style={opt}>All seasons</option>
              {years.map(y => <option key={y} value={y} style={opt}>{y}</option>)}
            </select>
            <select value={mgr} onChange={e => setMgr(e.target.value)} style={sel(text, border)}>
              <option value="all" style={opt}>All managers</option>
              {managers.map(([s, name]) => <option key={s} value={name} style={opt}>{name}</option>)}
            </select>
          </div>
        </div>
      </div>
      <p style={{ fontSize: 11, color: muted, marginBottom: 14, lineHeight: 1.6 }}>
        Overall is a weighted average of four 0–100 scores. {FACTORS.map(([, l, desc]) => <span key={l}><b style={{ color: text, fontWeight: 600 }}>{l}</b>: {desc}. </span>)}
        Click a game for both lineups.
      </p>
      <div>
        {list.slice(0, n).map((g, i) => (
          <div key={g.key} onClick={() => open(g)} style={{
            display: 'grid', gridTemplateColumns: effectiveMobile ? '28px 46px 1fr' : '32px 56px minmax(0, 1.3fr) 220px minmax(0, 1fr)',
            gap: effectiveMobile ? '6px 10px' : 16, alignItems: 'center', padding: '12px 10px', cursor: 'pointer',
            borderTop: `1px solid ${border}`, background: i % 2 ? 'transparent' : cardBg,
          }}>
            <span style={{ fontSize: 12, color: muted, fontVariantNumeric: 'tabular-nums' }}>{i + 1}</span>
            <span style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? 22 : 26, color: gold, fontVariantNumeric: 'tabular-nums' }}>{Math.round(sort === 'score' ? g.score : val(g))}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                {g.w.mgr} <span style={{ fontVariantNumeric: 'tabular-nums' }}>{g.w.score.toFixed(1)}</span>
                <span style={{ color: muted, fontWeight: 400 }}>{g.tie ? ' tied ' : ' def. '}</span>
                {g.l.mgr} <span style={{ fontVariantNumeric: 'tabular-nums' }}>{g.l.score.toFixed(1)}</span>
              </div>
              <div style={{ fontSize: 11, color: muted, marginTop: 2 }}>
                {g.year} · {g.kind === 'po' ? `${g.round}${per(g)}` : `Week ${g.week}`}
                {g.kind === 'reg' && g.why ? ` · ${g.why}` : ''}
                {' · '}margin {(g.w.score - g.l.score).toFixed(2)}
              </div>
            </div>
            <div style={{ display: 'grid', gap: 3, gridColumn: effectiveMobile ? '2 / 4' : undefined }}>
              {FACTORS.map(([k, l]) => <div key={k}>{bar(g.f[k], l)}</div>)}
            </div>
            <div style={{ fontSize: 11, color: muted, gridColumn: effectiveMobile ? '2 / 4' : undefined, lineHeight: 1.5 }}>
              {g.greats.length
                ? g.greats.slice(0, 4).map(p => (
                  <span key={`${p.name}${p.week}`} style={{ display: 'inline-block', marginRight: 10 }}>
                    <span style={{ color: text, fontWeight: p.elite ? 700 : 500 }}>{p.name}</span> {p.pts.toFixed(1)}
                  </span>
                ))
                : g.w.players ? 'No standout days' : 'No player lines before 2019'}
            </div>
          </div>
        ))}
      </div>
      {list.length > n && (
        <button onClick={() => setN(n + 25)} style={{ ...sel(muted, border), marginTop: 14, cursor: 'pointer', padding: '6px 14px' }}>
          Show 25 more ({list.length - n} left)
        </button>
      )}
      {!list.length && <p style={{ color: muted, fontSize: 12 }}>No games match.</p>}
    </div>
  )
}

export function HallOfRecords({ games, power, managers, text, muted, border, bg, cardBg, gold, effectiveMobile }) {
  const drill = useDrill()
  const [year, setYear] = useState('all')
  const [mgr, setMgr] = useState('all')
  const [open, setOpen] = useState(() => new Set())
  const sections = useMemo(() => (games?.length
    ? recordBook({ games, power, year: year === 'all' ? null : Number(year), mgr: mgr === 'all' ? null : mgr }) : []), [games, power, year, mgr])
  if (!games?.length) return <p style={{ color: muted, fontSize: '12px' }}>Loading…</p>
  const years = [...new Set(games.map(g => g.year))].sort((a, b) => b - a)
  const toggle = id => setOpen(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n })
  const label = { fontSize: '10px', letterSpacing: '0.25em', textTransform: 'uppercase', color: muted, margin: '0 0 6px' }
  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <p style={label}>Season · manager</p>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <select value={year} onChange={e => setYear(e.target.value)} style={sel(text, border)}>
            <option value="all" style={opt}>All seasons</option>
            {years.map(y => <option key={y} value={y} style={opt}>{y}</option>)}
          </select>
          <select value={mgr} onChange={e => setMgr(e.target.value)} style={sel(text, border)}>
            <option value="all" style={opt}>All managers</option>
            {managers.map(([sl, name]) => <option key={sl} value={name} style={opt}>{name}</option>)}
          </select>
          {(year !== 'all' || mgr !== 'all') && (
            <button onClick={() => { setYear('all'); setMgr('all') }} style={{ ...sel(muted, border), cursor: 'pointer', border: 'none', textDecoration: 'underline' }}>Clear</button>
          )}
        </div>
      </div>
      <p style={{ fontSize: 11, color: muted, marginBottom: 18, lineHeight: 1.6 }}>
        Top 5 in every category; click a category&apos;s title for its top 20. With a manager picked, team and player records are that manager&apos;s own
        and head-to-head records are games that manager played in. Player records start in 2019, when weekly lineups begin; team records go back to the first season.
        Consolation games are left out because lineups there are often abandoned (the Mol Bowl counts).
        Every score is one week: the two-week playoff rounds of 2019–20 count as two separate weeks, never their two-week total. Click any row for the details.
      </p>
      {sections.map(s => (
        <div key={s.section} style={{ marginBottom: 34 }}>
          <p style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? 22 : 26, marginBottom: 2 }}>{s.section}</p>
          {s.note && <p style={{ fontSize: 11, color: muted, marginBottom: 12 }}>{s.note}</p>}
          <div style={{ display: 'grid', gridTemplateColumns: effectiveMobile ? '1fr' : 'repeat(3, minmax(0, 1fr))', gap: 14, alignItems: 'start' }}>
            {s.cats.map(c => {
              const big = open.has(c.id)
              const rows = c.rows.slice(0, big ? 20 : 5)
              return (
                <div key={c.id} style={{ background: cardBg, border: `1px solid ${big ? gold : border}`, padding: '12px 14px' }}>
                  <button onClick={() => toggle(c.id)} title={big ? 'Show top 5' : 'Show top 20'} style={{
                    display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, background: 'none', border: 'none', padding: 0,
                    cursor: c.rows.length > 5 ? 'pointer' : 'default', fontFamily: "'Inter', sans-serif", textAlign: 'left', marginBottom: c.note ? 0 : 8,
                  }}>
                    <span style={{ fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: muted }}>{c.title}</span>
                    {c.rows.length > 5 && <span style={{ fontSize: 10, color: gold, whiteSpace: 'nowrap' }}>{big ? 'Top 5 ▴' : `Top ${Math.min(20, c.rows.length)} ▾`}</span>}
                  </button>
                  {c.note && <p style={{ fontSize: 10, color: muted, marginBottom: 8, opacity: 0.8 }}>{c.note}</p>}
                  {rows.length ? rows.map((r, i) => (
                    <div key={i} onClick={() => r.drill && drill.open(r.drill)} style={{
                      display: 'grid', gridTemplateColumns: '18px 62px minmax(0, 1fr)', gap: 8, alignItems: 'baseline',
                      padding: '5px 0', borderTop: i ? `1px solid ${border}` : 'none', cursor: r.drill ? 'pointer' : 'default',
                    }}>
                      <span style={{ fontSize: 11, color: muted }}>{i + 1}</span>
                      <span style={{ fontSize: i ? 13 : 15, fontWeight: 700, color: i ? text : gold, fontVariantNumeric: 'tabular-nums' }}>{r.value}</span>
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.main}</span>
                        <span style={{ display: 'block', fontSize: 10, color: muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.sub}</span>
                      </span>
                    </div>
                  )) : <p style={{ fontSize: 11, color: muted }}>None for this filter.</p>}
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
