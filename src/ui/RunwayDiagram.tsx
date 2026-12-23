import type { AirportSpec } from '../data/airports'

interface Props {
  airport: AirportSpec
  primaryOnly?: boolean
}

/**
 * Stylised north-up airfield diagram. Primary runway is length-accurate, secondary
 * runways are placed using the approximate offsets in the airport data.
 */
export function RunwayDiagram({ airport, primaryOnly = false }: Props) {
  const W = 220
  const H = 120
  const cx = W / 2
  const cy = H / 2
  const runways = primaryOnly ? airport.runways.filter((r) => r.primary) : airport.runways
  const maxExtent = Math.max(
    ...runways.map((r) => r.length / 2 + (r.primary ? 0 : Math.hypot(r.offset.x, r.offset.z) * 0.55)),
    800,
  )
  const k = 88 / maxExtent

  return (
    <svg className="rwy-diagram" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${airport.name} runway layout`}>
      <defs>
        <pattern id={`grid-${airport.id}`} width="11" height="11" patternUnits="userSpaceOnUse">
          <path d="M11 0H0V11" fill="none" stroke="rgba(160,180,200,0.09)" strokeWidth="0.6" />
        </pattern>
      </defs>
      <rect x="0" y="0" width={W} height={H} rx="8" fill="#071320" />
      <rect x="0.5" y="0.5" width={W - 1} height={H - 1} rx="8" fill={`url(#grid-${airport.id})`} />
      {/* compass */}
      <g transform={`translate(${W - 16} 15)`}>
        <circle r="7.5" fill="none" stroke="rgba(183,202,219,0.28)" strokeWidth="0.8" />
        <path d="M0 -5.4 L2.2 1.6 L0 0.4 L-2.2 1.6 Z" fill="#d9a766" />
        <text x="0" y="6.5" textAnchor="middle" className="rwy-north">
          N
        </text>
      </g>
      {runways.map((r) => {
        const ox = (r.offset.x ?? 0) * k * 0.55
        const oz = (r.offset.z ?? 0) * k * 0.55
        const len = r.length * k
        const thickness = Math.max(4.6, Math.min(8, r.width * k * 2.6))
        return (
          <g key={r.designator.join('')} transform={`translate(${cx + ox} ${cy + oz}) rotate(${r.heading})`}>
            {/* stopway / clearway shading */}
            <rect x={-len / 2 - 5} y={-thickness / 2 - 3} width={len + 10} height={thickness + 6} rx="3" fill="rgba(5,12,22,0.55)" />
            <rect
              x={-len / 2}
              y={-thickness / 2}
              width={len}
              height={thickness}
              rx="1.4"
              fill={r.primary ? '#22364a' : '#172838'}
              stroke={r.primary ? 'rgba(135, 170, 198, 0.6)' : 'rgba(135, 153, 170, 0.28)'}
              strokeWidth="0.7"
            />
            <line x1={-len / 2 + 8} y1="0" x2={len / 2 - 8} y2="0" stroke="rgba(243,245,247,0.6)" strokeWidth="0.8" strokeDasharray="5 5" />
            {r.primary && <rect x={-len / 2} y={-thickness / 2} width="10" height={thickness} fill="rgba(243,245,247,0.8)" rx="1" />}
            <text x={-len / 2 - 4} y="2.4" textAnchor="end" className="rwy-num">
              {r.designator[0]}
            </text>
            <text x={len / 2 + 4} y="2.4" textAnchor="start" className="rwy-num">
              {r.designator[1]}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
