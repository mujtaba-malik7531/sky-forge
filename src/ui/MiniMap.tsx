import { memo } from 'react'
import type { AirportSpec } from '../data/airports'
import type { FlightSnapshot } from '../sim/physics'
import type { TaskState } from '../sim/tasks'
import { IconNavigation } from './Icons'

interface Props {
  snap: FlightSnapshot
  airport: AirportSpec
  taskState: TaskState | null
}

const C = 120
const R = 104
const RANGE_M = 2400
const K = R / RANGE_M // px per metre

const toDeg = (rad: number) => (rad * 180) / Math.PI

export const MiniMap = memo(function MiniMap({ snap, airport, taskState }: Props) {
  const rw = airport.runways[0]
  const h = (rw.heading * Math.PI) / 180
  // world XZ offsets (x east, z south) per metre along runway heading and to its right
  const dirX = Math.sin(h)
  const dirZ = -Math.cos(h)
  const half = rw.length / 2
  // world → map (north-up, aircraft at centre)
  const mx = (wx: number) => C + (wx - snap.x) * K
  const my = (wz: number) => C + (wz - snap.z) * K
  const pt = (along: number) => ({ x: mx(dirX * along), y: my(dirZ * along) })
  const a = pt(-half)
  const b = pt(half)
  const ext1 = pt(half + 1300)
  const ext2 = pt(-half - 700)

  // active guidance target
  const wp = taskState?.waypoint ?? null
  let guideLabel = `${airport.icao} · Airfield`
  let guideDx = 0 - snap.x
  let guideDz = 0 - snap.z
  let guideRadius = 0
  if (wp) {
    guideLabel = wp.label === 'THRESHOLD' ? `${airport.icao} threshold` : `WP ${wp.label}`
    guideDx = wp.x - snap.x
    guideDz = wp.z - snap.z
    guideRadius = wp.radiusM
  }
  const guideDist = Math.hypot(guideDx, guideDz)
  const guideBearing = (toDeg(Math.atan2(guideDx, -guideDz)) + 360) % 360
  const rel = ((guideBearing - snap.heading + 540) % 360) - 180
  const relSide = Math.abs(rel) < 2 ? 'Ahead' : rel > 0 ? `Turn right ${Math.round(Math.abs(rel))}°` : `Turn left ${Math.round(Math.abs(rel))}°`

  // wind: snapshot.windDirection is the direction the wind is blowing toward
  const windFrom = (snap.windDirection + 180) % 360

  return (
    <div className="minimap panel">
      <div className="minimap-head">
        <span className="eyebrow">Nav map · 2.4 km</span>
        <span className="minimap-wind">Wind {windFrom.toFixed(0).padStart(3, '0')}° / {snap.windSpeed.toFixed(0)} kt</span>
      </div>
      <svg viewBox="0 0 240 240" className="minimap-svg" role="img" aria-label="Moving map with runway and waypoint">
        <defs>
          <clipPath id="mm-clip">
            <circle cx={C} cy={C} r={R} />
          </clipPath>
          <radialGradient id="mm-bg" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#0a1828" />
            <stop offset="100%" stopColor="#050c16" />
          </radialGradient>
        </defs>
        <circle cx={C} cy={C} r={R + 5} className="mm-bezel" />
        <circle cx={C} cy={C} r={R} fill="url(#mm-bg)" />
        <g clipPath="url(#mm-clip)">
          {/* range rings */}
          {[R * 0.33, R * 0.66].map((r) => (
            <circle key={r} cx={C} cy={C} r={r} className="mm-ring" />
          ))}
          {/* graticule lines through aircraft, drifting with position */}
          <line x1={C - R} y1={C} x2={C + R} y2={C} className="mm-cross" />
          <line x1={C} y1={C - R} x2={C} y2={C + R} className="mm-cross" />
          {/* extended centreline */}
          <line x1={ext2.x} y1={ext2.y} x2={ext1.x} y2={ext1.y} className="mm-centreline" />
          {/* secondary runways (approximate, for flavour) */}
          {airport.runways.slice(1).map((r, i) => {
            const rh = (r.heading * Math.PI) / 180
            const dx = Math.sin(rh)
            const dz = -Math.cos(rh)
            const ox = r.offset.x ?? 0
            const oz = r.offset.z ?? 0
            const hl = r.length / 2
            return (
              <line
                key={i}
                x1={mx(ox - dx * hl)}
                y1={my(oz - dz * hl)}
                x2={mx(ox + dx * hl)}
                y2={my(oz + dz * hl)}
                className="mm-runway-secondary"
              />
            )
          })}
          {/* primary runway */}
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="mm-runway-halo" />
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="mm-runway" />
          {/* threshold bar and numbers */}
          <circle cx={b.x} cy={b.y} r="3" className="mm-threshold" />
          <text x={b.x + 6} y={b.y - 5} className="mm-label mm-label-rwy">
            {rw.designator[0]}
          </text>
          <text x={a.x - 6} y={a.y + 11} textAnchor="end" className="mm-label">
            {rw.designator[1]}
          </text>
          {/* mission waypoints */}
          {taskState?.waypoints.map((w) => (
            <g key={w.label}>
              <circle cx={mx(w.x)} cy={my(w.z)} r={Math.max(6, w.radiusM * K)} className="mm-wp-ring" />
              <text x={mx(w.x)} y={my(w.z) + 3} textAnchor="middle" className="mm-label mm-label-wp">
                {w.label}
              </text>
            </g>
          ))}
          {wp && wp.label === 'THRESHOLD' && (
            <circle cx={mx(wp.x)} cy={my(wp.z)} r={Math.max(8, wp.radiusM * K)} className="mm-wp-ring" />
          )}
          {/* guidance line */}
          {(wp || snap.distanceToAirport > 400) && (
            <line
              x1={C}
              y1={C}
              x2={C + guideDx * K}
              y2={C + guideDz * K}
              className="mm-guidance"
            />
          )}
          {/* aircraft */}
          <g transform={`translate(${C} ${C}) rotate(${snap.heading})`}>
            <path d="M0 -10 L6.6 8 L0 4.6 L-6.6 8 Z" className="mm-plane" />
          </g>
        </g>
        {/* compass */}
        <line x1={C} y1={C - R + 1} x2={C} y2={C - R + 8} className="mm-north" />
        <text x={C} y={C - R + 19} textAnchor="middle" className="mm-compass mm-compass-n">
          N
        </text>
        <text x={C + R - 11} y={C + 3.5} textAnchor="middle" className="mm-compass">
          E
        </text>
        <text x={C} y={C + R - 7} textAnchor="middle" className="mm-compass">
          S
        </text>
        <text x={C - R + 11} y={C + 3.5} textAnchor="middle" className="mm-compass">
          W
        </text>
      </svg>
      <div className="minimap-guide">
        <span className="guide-arrow" style={{ transform: `rotate(${rel}deg)` }} aria-hidden="true">
          <IconNavigation size={16} />
        </span>
        <div className="guide-text">
          <strong>{guideLabel}</strong>
          <span>
            {guideDist >= 1000 ? `${(guideDist / 1000).toFixed(1)} km` : `${Math.round(guideDist)} m`} · {relSide}
          </span>
        </div>
        {guideRadius > 0 && <span className="guide-radius">R {Math.round(guideRadius)} m</span>}
      </div>
      <div className="minimap-foot">
        <span>TAS {Math.round(snap.tas)} kt</span>
        <span>{snap.heading.toFixed(0).padStart(3, '0')}° HDG</span>
        <span>
          {Math.abs(snap.x / 1000).toFixed(1)} km {snap.x >= 0 ? 'E' : 'W'} · {Math.abs(snap.z / 1000).toFixed(1)} km{' '}
          {snap.z >= 0 ? 'S' : 'N'}
        </span>
      </div>
    </div>
  )
})
