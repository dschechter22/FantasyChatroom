// Chart detail popups, shown centered over the chart instead of beside the
// point you're on.

// Recharts <Tooltip wrapperStyle={centeredTooltip}>: the wrapper fills the
// chart and centers the box in it, wherever the cursor is.
export const centeredTooltip = {
  transform: 'none',
  left: 0,
  top: 0,
  width: '100%',
  height: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  pointerEvents: 'none',
  transition: 'none',
  zIndex: 5,
}

// For hand-drawn SVG charts: a box centered in a W x H viewBox.
// lines: [{ text, size?, serif?, color? }] — the first line is the title.
export function SvgTip({ W, H, lines, d, border, text, muted }) {
  if (!lines?.length) return null
  const rows = lines.map((l, i) => ({ size: i === 0 ? 13 : 11, ...l }))
  const tw = Math.max(150, ...rows.map(l => l.text.length * l.size * 0.56)) + 22
  const th = rows.reduce((s, l) => s + l.size + 5, 0) + 16
  const tx = (W - tw) / 2
  const ty = (H - th) / 2
  let y = ty + 8
  return (
    <g style={{ pointerEvents: 'none' }}>
      <rect x={tx} y={ty} width={tw} height={th} rx={3} fill={d ? '#2b3242' : '#fff'} stroke={border} strokeWidth={1}
        style={{ filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.25))' }} />
      {rows.map((l, i) => {
        y += l.size + 5
        return (
          <text key={i} x={tx + 11} y={y - 3} fontSize={l.size}
            fontFamily={(l.serif ?? i === 0) ? 'Playfair Display, serif' : 'Inter, sans-serif'}
            fill={l.color || (i === 0 ? text : l.muted ? muted : text)}>
            {l.text}
          </text>
        )
      })}
    </g>
  )
}
