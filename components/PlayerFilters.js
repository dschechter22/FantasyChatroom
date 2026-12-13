'use client'
import { useState } from 'react'

// Shared player / manager / year filter state for player-level charts and tables.
export function usePlayerFilters() {
  const [q, setQ] = useState('')
  const [mgr, setMgr] = useState('all')
  const [from, setFrom] = useState('all')
  const [to, setTo] = useState('all')
  const reset = () => { setQ(''); setMgr('all'); setFrom('all'); setTo('all') }
  const active = q.trim() !== '' || mgr !== 'all' || from !== 'all' || to !== 'all'
  return { q, setQ, mgr, setMgr, from, setFrom, to, setTo, reset, active }
}

// Test one item. Each getter may be omitted to skip that filter.
// manager is matched against `mgr` (pass whatever key the options use: slug or name).
export function matchesFilters(f, { player, manager, year }) {
  const q = f.q.trim().toLowerCase()
  if (q && player != null && !String(player).toLowerCase().includes(q)) return false
  if (f.mgr !== 'all' && manager !== undefined && manager !== f.mgr) return false
  if (year != null) {
    if (f.from !== 'all' && year < Number(f.from)) return false
    if (f.to !== 'all' && year > Number(f.to)) return false
  }
  return true
}

export const inYears = (f, year) =>
  (f.from === 'all' || year >= Number(f.from)) && (f.to === 'all' || year <= Number(f.to))

// managers: [[value, label]]; years: [number]
export default function PlayerFilterBar({ f, managers, years, text, muted, border, cardBg, effectiveMobile, showPlayer = true, label = 'Filter' }) {
  const ctl = {
    background: cardBg || 'transparent', border: `1px solid ${border}`, color: text,
    padding: '6px 10px', fontSize: '12px', fontFamily: "'Inter', sans-serif", outline: 'none',
  }
  return (
    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
      <span style={{ fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: muted, marginRight: '4px' }}>{label}</span>
      {showPlayer && (
        <input value={f.q} onChange={e => f.setQ(e.target.value)} placeholder="Player name…"
          style={{ ...ctl, width: effectiveMobile ? '100%' : '200px' }} />
      )}
      <select value={f.mgr} onChange={e => f.setMgr(e.target.value)} style={ctl}>
        <option value="all">All managers</option>
        {managers.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <select value={f.from} onChange={e => f.setFrom(e.target.value)} style={ctl}>
        <option value="all">From year</option>
        {years.map(y => <option key={y} value={y}>{y}</option>)}
      </select>
      <select value={f.to} onChange={e => f.setTo(e.target.value)} style={ctl}>
        <option value="all">To year</option>
        {years.map(y => <option key={y} value={y}>{y}</option>)}
      </select>
      {f.active && (
        <button onClick={f.reset} style={{ ...ctl, cursor: 'pointer', fontSize: '11px', letterSpacing: '0.1em', textTransform: 'uppercase' }}>Reset</button>
      )}
    </div>
  )
}

export function SortSelect({ value, onChange, options, text, border, cardBg }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} style={{
      background: cardBg || 'transparent', border: `1px solid ${border}`, color: text,
      padding: '6px 10px', fontSize: '12px', fontFamily: "'Inter', sans-serif", outline: 'none', cursor: 'pointer',
    }}>
      {options.map(([v, l]) => <option key={v} value={v}>Sort: {l}</option>)}
    </select>
  )
}
