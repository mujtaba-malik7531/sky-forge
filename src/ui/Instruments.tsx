import { memo, useId } from 'react'
import type { AircraftSpec } from '../data/aircraft'
import type { FlightSnapshot } from '../sim/physics'

const CX = 60
const CY = 62
const R_TICK_OUT = 50
const R_TICK_IN = 45.5
const R_LABEL = 36.5

const rad = (deg: number) => ((deg - 90) * Math.PI) / 180
const polar = (r: number, deg: number, cx = CX, cy = CY): [number, number] => {
  const a = rad(deg)
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]
}
const arcPath = (r: number, a0: number, a1: number, cy = CY): string => {
  const [x0, y0] = polar(r, a0, CX, cy)
  const [x1, y1] = polar(r, a1, CX, cy)
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

function Needle({ angle, length = 48, width = 2.4, color = '#d9a766', tail = 10 }: { angle: number; length?: number; width?: number; color?: string; tail?: number }) {
  return (
    <g transform={`rotate(${angle} 60 62)`}>
      <polygon
        points={`60,${62 - length} ${60 + width},${62 - 8} 60,${62 + tail} ${60 - width},${62 - 8}`}
        fill={color}
        stroke="#07111f"
        strokeWidth="0.5"
      />
      <circle cx="60" cy="62" r="4.4" fill="#122235" stroke="#31485f" strokeWidth="1" />
      <circle cx="60" cy="62" r="1.6" fill={color} />
    </g>
  )
}

function Digital({ text, sub, y = 99 }: { text: string; sub?: string; y?: number }) {
  return (
    <>
      <rect x="34" y={y - 9.5} width="52" height={sub ? 17 : 12.5} rx="2.2" fill="#050c16" stroke="#223548" strokeWidth="0.7" />
      <text x="60" y={y} className="g-digital" textAnchor="middle">
        {text}
      </text>
      {sub && (
        <text x="60" y={y + 6.6} className="g-sub" textAnchor="middle">
          {sub}
        </text>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Airspeed                                                            */
/* ------------------------------------------------------------------ */
export function AirspeedIndicator({ value, spec }: { value: number; spec: AircraftSpec }) {
  const vStall = spec.stallSpeed * 1.94384
  const vne = spec.vne * 1.94384
  const vmax = Math.ceil((vne * 1.32) / 50) * 50
  const sweep = 270
  const start = -135
  const ang = (v: number) => start + clamp(v / vmax, 0, 1.03) * sweep
  const vNo = vne * 0.86
  const ticks = []
  for (let i = 0; i <= 40; i++) {
    const v = (i / 40) * vmax
    const major = i % 4 === 0
    const a = ang(v)
    const [x0, y0] = polar(major ? R_TICK_OUT : R_TICK_OUT - 2.2, a)
    const [x1, y1] = polar(R_TICK_IN, a)
    ticks.push(<line key={i} x1={x0} y1={y0} x2={x1} y2={y1} className={major ? 'g-tick g-tick-major' : 'g-tick'} />)
    if (major) {
      const [lx, ly] = polar(R_LABEL, a)
      ticks.push(
        <text key={`l${i}`} x={lx} y={ly + 2.6} className="g-num" textAnchor="middle">
          {Math.round(v)}
        </text>,
      )
    }
  }
  const v = clamp(value, 0, vmax * 1.05)
  return (
    <svg viewBox="0 0 120 120" className="gauge" role="img" aria-label={`Airspeed ${value.toFixed(0)} knots`}>
      <defs>
        <radialGradient id="asiFace" cx="50%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#122236" />
          <stop offset="100%" stopColor="#091524" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" className="g-bezel" />
      <circle cx="60" cy="60" r="53" fill="url(#asiFace)" />
      <text x="60" y="16.5" className="g-title" textAnchor="middle">
        Airspeed
      </text>
      {/* speed arcs */}
      <path d={arcPath(48.6, ang(vStall * 0.95), ang(vStall + (vNo - vStall) * 0.42))} className="g-arc g-arc-white" />
      <path d={arcPath(48.6, ang(vStall + (vNo - vStall) * 0.08), ang(vNo))} className="g-arc g-arc-green" />
      <path d={arcPath(48.6, ang(vNo), ang(vne))} className="g-arc g-arc-yellow" />
      <line
        x1={polar(46.4, ang(vne))[0]}
        y1={polar(46.4, ang(vne))[1]}
        x2={polar(51.4, ang(vne))[0]}
        y2={polar(51.4, ang(vne))[1]}
        className="g-redline"
      />
      {ticks}
      <Needle angle={ang(v)} />
      <Digital text={value.toFixed(0)} sub="knots" y={98.5} />
      <text x="60" y="110.5" className="g-foot" textAnchor="middle">
        IAS
      </text>
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/* Attitude                                                            */
/* ------------------------------------------------------------------ */
export function AttitudeIndicator({ pitch, roll, slip }: { pitch: number; roll: number; slip: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const clipId = `att-clip-${id}`
  const skyId = `att-sky-${id}`
  const gndId = `att-gnd-${id}`
  const pitchPx = 2.05
  const rollClamped = clamp(roll, -180, 180)
  const ladder = []
  for (let deg = -30; deg <= 30; deg += 5) {
    if (deg === 0) continue
    const y = -deg * 6.2
    const w = deg % 10 === 0 ? 20 : 8
    ladder.push(<line key={deg} x1={-w} y1={y} x2={w} y2={y} className="att-ladder" />)
    if (deg % 10 === 0) {
      ladder.push(
        <text key={`t${deg}`} x={-w - 3} y={y + 2.4} className="att-ladder-text" textAnchor="end">
          {Math.abs(deg)}
        </text>,
        <text key={`u${deg}`} x={w + 3} y={y + 2.4} className="att-ladder-text" textAnchor="start">
          {Math.abs(deg)}
        </text>,
      )
    }
  }
  // bank scale ticks
  const bankTicks = []
  for (const b of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const a = b
    const rOut = 51.5
    const rIn = b % 30 === 0 || b === 0 ? 46.5 : 48.5
    const [x0, y0] = polar(rIn, a, 60, 60)
    const [x1, y1] = polar(rOut, a, 60, 60)
    bankTicks.push(<line key={b} x1={x0} y1={y0} x2={x1} y2={y1} className="att-bank-tick" />)
  }
  const ballX = 60 + clamp(slip * 0.85, -9.5, 9.5)
  return (
    <svg viewBox="0 0 120 120" className="gauge" role="img" aria-label={`Attitude pitch ${pitch.toFixed(0)} roll ${roll.toFixed(0)}`}>
      <defs>
        <clipPath id={clipId}>
          <circle cx="60" cy="60" r="52" />
        </clipPath>
        <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1c4667" />
          <stop offset="100%" stopColor="#4f8db3" />
        </linearGradient>
        <linearGradient id={gndId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6c5438" />
          <stop offset="100%" stopColor="#3a2c1f" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="58" className="g-bezel" />
      <g clipPath={`url(#${clipId})`}>
        <g transform={`translate(60 ${60 + clamp(pitch, -60, 60) * pitchPx}) rotate(${-rollClamped})`}>
          <rect x="-240" y="-320" width="480" height="320" fill={`url(#${skyId})`} />
          <rect x="-240" y="0" width="480" height="320" fill={`url(#${gndId})`} />
          <line x1="-240" y1="0" x2="240" y2="0" className="att-horizon" />
          {ladder}
        </g>
        {/* fixed aircraft reference */}
        <g className="att-plane">
          <path d="M16 64 H44 L48 68" />
          <path d="M104 64 H76 L72 68" />
          <circle cx="60" cy="64" r="2.2" />
        </g>
        {/* bank pointer rotates with roll */}
        <g transform={`rotate(${rollClamped} 60 60)`}>
          <path d="M60 8.2 L56.6 14 H63.4 Z" className="att-pointer" />
        </g>
        {/* slip tube */}
        <rect x="44" y="100.5" width="32" height="6.6" rx="3.3" className="att-slip-tube" />
        <circle cx={ballX} cy="103.8" r="3" className="att-slip-ball" />
      </g>
      <circle cx="60" cy="60" r="52.4" className="att-ring" />
      {bankTicks}
      <circle cx="60" cy="60" r="57.6" fill="none" stroke="#07111f" strokeWidth="1.2" />
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/* Altimeter                                                           */
/* ------------------------------------------------------------------ */
export function Altimeter({ altitude }: { altitude: number }) {
  const ticks = []
  for (let i = 0; i < 50; i++) {
    const deg = (i / 50) * 360
    const major = i % 5 === 0
    const [x0, y0] = polar(major ? R_TICK_OUT : R_TICK_OUT - 2, deg)
    const [x1, y1] = polar(R_TICK_IN, deg)
    ticks.push(<line key={i} x1={x0} y1={y0} x2={x1} y2={y1} className={major ? 'g-tick g-tick-major' : 'g-tick'} />)
    if (major) {
      const [lx, ly] = polar(R_LABEL + 0.5, deg)
      ticks.push(
        <text key={`l${i}`} x={lx} y={ly + 3.2} className="g-num g-num-lg" textAnchor="middle">
          {i / 5}
        </text>,
      )
    }
  }
  const thousands = (((altitude % 10000) + 10000) % 10000) / 1000
  const angle = (thousands / 10) * 360
  return (
    <svg viewBox="0 0 120 120" className="gauge" role="img" aria-label={`Altitude ${altitude.toFixed(0)} feet`}>
      <defs>
        <radialGradient id="altFace" cx="50%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#122236" />
          <stop offset="100%" stopColor="#091524" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" className="g-bezel" />
      <circle cx="60" cy="60" r="53" fill="url(#altFace)" />
      <text x="60" y="16.5" className="g-title" textAnchor="middle">
        Altimeter
      </text>
      {ticks}
      <Needle angle={angle} length={46} width={2.8} color="#e8edf2" tail={8} />
      <circle cx="60" cy="62" r="2" fill="#d9a766" />
      <Digital text={Math.round(altitude).toLocaleString('en-US')} sub="ft" y={98.5} />
      <text x="60" y="110.5" className="g-foot" textAnchor="middle">
        29.92 IN
      </text>
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/* Vertical speed                                                      */
/* ------------------------------------------------------------------ */
export function VerticalSpeed({ vs }: { vs: number }) {
  const max = 2000
  const sweep = 270
  const start = -135
  const ang = (v: number) => start + (clamp(v, -max, max) / (max * 2) + 0.5) * sweep
  const ticks = []
  for (let v = -2000; v <= 2000; v += 100) {
    const major = v % 500 === 0
    const a = ang(v)
    const [x0, y0] = polar(major ? R_TICK_OUT : R_TICK_OUT - 2.2, a)
    const [x1, y1] = polar(R_TICK_IN, a)
    ticks.push(<line key={v} x1={x0} y1={y0} x2={x1} y2={y1} className={v === 0 ? 'g-tick g-tick-major' : 'g-tick'} />)
    if (v % 500 === 0) {
      const [lx, ly] = polar(R_LABEL, a)
      ticks.push(
        <text key={`l${v}`} x={lx} y={ly + 2.6} className="g-num" textAnchor="middle">
          {Math.abs(v / 100)}
        </text>,
      )
    }
  }
  return (
    <svg viewBox="0 0 120 120" className="gauge" role="img" aria-label={`Vertical speed ${vs.toFixed(0)} feet per minute`}>
      <defs>
        <radialGradient id="vsiFace" cx="50%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#122236" />
          <stop offset="100%" stopColor="#091524" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" className="g-bezel" />
      <circle cx="60" cy="60" r="53" fill="url(#vsiFace)" />
      <text x="60" y="16.5" className="g-title" textAnchor="middle">
        Vertical speed
      </text>
      {ticks}
      <text x="26" y="45" className="g-micro" textAnchor="middle">
        UP
      </text>
      <text x="94" y="45" className="g-micro" textAnchor="middle">
        DN
      </text>
      <Needle angle={ang(vs)} length={46} width={2.4} color="#d9a766" />
      <Digital text={`${vs >= 0 ? '+' : '−'}${Math.abs(vs).toFixed(0)}`} sub="ft / min" y={98.5} />
      <text x="60" y="110.5" className="g-foot" textAnchor="middle">
        100 FT × 1000
      </text>
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/* Heading / Directional gyro                                          */
/* ------------------------------------------------------------------ */
export function HeadingIndicator({ heading }: { heading: number }) {
  const h = ((heading % 360) + 360) % 360
  const ticks = []
  for (let i = 0; i < 72; i++) {
    const deg = i * 5
    const major = i % 2 === 0
    const a = deg
    const [x0, y0] = polar(major ? 50 : 48, a, 60, 60)
    const [x1, y1] = polar(43, a, 60, 60)
    ticks.push(<line key={i} x1={x0} y1={y0} x2={x1} y2={y1} className={major ? 'g-tick g-tick-major' : 'g-tick'} />)
  }
  const labels: { d: number; t: string; big?: boolean }[] = [
    { d: 0, t: 'N', big: true },
    { d: 30, t: '3' },
    { d: 60, t: '6' },
    { d: 90, t: 'E', big: true },
    { d: 120, t: '12' },
    { d: 150, t: '15' },
    { d: 180, t: 'S', big: true },
    { d: 210, t: '21' },
    { d: 240, t: '24' },
    { d: 270, t: 'W', big: true },
    { d: 300, t: '30' },
    { d: 330, t: '33' },
  ]
  return (
    <svg viewBox="0 0 120 120" className="gauge" role="img" aria-label={`Heading ${h.toFixed(0)} degrees`}>
      <defs>
        <radialGradient id="hdgFace" cx="50%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#16202a" />
          <stop offset="100%" stopColor="#090e14" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" className="g-bezel" />
      <circle cx="60" cy="60" r="53" fill="url(#hdgFace)" />
      <g transform={`rotate(${-h} 60 60)`}>
        {ticks}
        {labels.map((l) => {
          const [lx, ly] = polar(35.5, l.d, 60, 60)
          return (
            <text key={l.d} x={lx} y={ly + 3} className={l.big ? 'g-card g-card-big' : 'g-card'} textAnchor="middle">
              {l.t}
            </text>
          )
        })}
        {/* lubber line inside card edge for readability */}
        <line x1="60" y1="7" x2="60" y2="13" className="g-lubber-card" />
      </g>
      <path d="M60 5.5 L55.8 12.4 H64.2 Z" className="att-pointer" />
      {/* aircraft silhouette */}
      <g className="hsi-plane">
        <path d="M60 46 L63.2 57 L74 62 L74 65 L63.2 62.2 L62.4 72 L67 75.5 L67 77.5 L60 76.2 L53 77.5 L53 75.5 L57.6 72 L56.8 62.2 L46 65 L46 62 L56.8 57 Z" />
      </g>
      <Digital text={`${h.toFixed(0).padStart(3, '0')}°`} sub="mag hdg" y={98.5} />
      <text x="60" y="110.5" className="g-foot" textAnchor="middle">
        Directional gyro
      </text>
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/* Turn coordinator                                                    */
/* ------------------------------------------------------------------ */
export function TurnCoordinator({ roll, slip }: { roll: number; slip: number }) {
  const ballX = 60 + clamp(slip * 0.95, -10, 10)
  const bank = clamp(roll, -60, 60)
  return (
    <svg viewBox="0 0 120 120" className="gauge" role="img" aria-label={`Turn coordinator, slip ${slip.toFixed(1)}`}>
      <defs>
        <radialGradient id="tcFace" cx="50%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#122236" />
          <stop offset="100%" stopColor="#091524" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" className="g-bezel" />
      <circle cx="60" cy="60" r="53" fill="url(#tcFace)" />
      <text x="60" y="16.5" className="g-title" textAnchor="middle">
        Turn coordinator
      </text>
      {/* standard rate marks */}
      <path d={arcPath(40, -18, 18)} className="g-arc g-arc-dim" />
      <line x1={polar(38, -18)[0]} y1={polar(38, -18)[1]} x2={polar(46, -18)[0]} y2={polar(46, -18)[1]} className="g-tick g-tick-major" />
      <line x1={polar(38, 18)[0]} y1={polar(38, 18)[1]} x2={polar(46, 18)[0]} y2={polar(46, 18)[1]} className="g-tick g-tick-major" />
      <text x="33" y="82" className="g-micro" textAnchor="middle">
        L
      </text>
      <text x="87" y="82" className="g-micro" textAnchor="middle">
        R
      </text>
      <text x="60" y="27" className="g-foot" textAnchor="middle">
        L · 2 MIN · R
      </text>
      {/* miniature aircraft */}
      <g transform={`rotate(${-bank * 0.55} 60 62)`}>
        <path d="M60 43 L64 56 L86 60 L86 63.5 L64 61.6 L64 70 L71 74 L71 77 L60 75 L49 77 L49 74 L56 70 L56 61.6 L34 63.5 L34 60 L56 56 Z" className="tc-plane" />
      </g>
      <circle cx="60" cy="60" r="2" fill="#d9a766" />
      {/* inclinometer */}
      <rect x="42" y="91" width="36" height="8.4" rx="4.2" className="att-slip-tube" />
      <line x1="57" y1="92.2" x2="57" y2="98.2" className="slip-mark" />
      <line x1="63" y1="92.2" x2="63" y2="98.2" className="slip-mark" />
      <circle cx={ballX} cy="95.2" r="3.4" className="att-slip-ball" />
      <text x="60" y="110" className="g-foot" textAnchor="middle">
        Slip / skid
      </text>
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/* Combined panel                                                      */
/* ------------------------------------------------------------------ */
interface PanelProps {
  snap: FlightSnapshot
  spec: AircraftSpec
}

export const InstrumentPanel = memo(function InstrumentPanel({ snap, spec }: PanelProps) {
  return (
    <div className="instruments" role="group" aria-label="Flight instruments">
      <div className="instrument">
        <AirspeedIndicator value={snap.ias} spec={spec} />
      </div>
      <div className="instrument instrument-ai">
        <AttitudeIndicator pitch={snap.pitch} roll={snap.roll} slip={snap.slip} />
      </div>
      <div className="instrument">
        <Altimeter altitude={snap.altitude} />
      </div>
      <div className="instrument">
        <TurnCoordinator roll={snap.roll} slip={snap.slip} />
      </div>
      <div className="instrument">
        <HeadingIndicator heading={snap.heading} />
      </div>
      <div className="instrument">
        <VerticalSpeed vs={snap.vs} />
      </div>
    </div>
  )
})

/* ------------------------------------------------------------------ */
/* Engine gauge (RPM / N1) & mini instruments                          */
/* ------------------------------------------------------------------ */
export function EngineGauge({ rpm, rpmPct, spec }: { rpm: number; rpmPct: number; spec: AircraftSpec }) {
  const pct = clamp(rpmPct * 100, 0, 105)
  const sweep = 250
  const start = -125
  const ang = (p: number) => start + (clamp(p, 0, 105) / 105) * sweep
  const ticks = []
  for (let i = 0; i <= 21; i++) {
    const major = i % 2 === 0
    const a = ang((i / 20) * 100)
    const [x0, y0] = polar(major ? 50 : 48, a)
    const [x1, y1] = polar(43, a)
    ticks.push(<line key={i} x1={x0} y1={y0} x2={x1} y2={y1} className={major ? 'g-tick g-tick-major' : 'g-tick'} />)
    if (i % 4 === 0) {
      const [lx, ly] = polar(34, a)
      ticks.push(
        <text key={`l${i}`} x={lx} y={ly + 2.8} className="g-num" textAnchor="middle">
          {i / 2}
        </text>,
      )
    }
  }
  const isPiston = spec.engineKind === 'piston'
  return (
    <svg viewBox="0 0 120 120" className="gauge gauge-sm" role="img" aria-label={isPiston ? `Engine ${rpm.toFixed(0)} RPM` : `Engine ${pct.toFixed(0)} percent`}>
      <defs>
        <radialGradient id="engFace" cx="50%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#122236" />
          <stop offset="100%" stopColor="#091524" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="58" className="g-bezel" />
      <circle cx="60" cy="60" r="53" fill="url(#engFace)" />
      <text x="60" y="17" className="g-title" textAnchor="middle">
        {isPiston ? 'Rpm' : 'Engine N1'}
      </text>
      <path d={arcPath(47.5, ang(40), ang(85))} className="g-arc g-arc-green" />
      <path d={arcPath(47.5, ang(92), ang(103))} className="g-arc g-arc-yellow" />
      {ticks}
      <Needle angle={ang(pct)} length={44} width={2.4} color="#d9a766" />
      <Digital text={isPiston ? Math.round(rpm).toString() : `${pct.toFixed(1)}%`} sub={isPiston ? 'RPM' : 'N1'} y={97.5} />
      <text x="60" y="110" className="g-foot" textAnchor="middle">
        {isPiston ? 'Lycoming IO-360' : spec.engineKind === 'turbofan' ? 'CFM56-7B' : 'F110-GE-129'}
      </text>
    </svg>
  )
}

export function FuelMiniGauge({ pct, fuel, capacity }: { pct: number; fuel: number; capacity: number }) {
  const c = clamp(pct, 0, 100)
  const low = c < 15
  return (
    <div className={`fuel-gauge ${low ? 'fuel-low' : ''}`} aria-label={`Fuel ${c.toFixed(0)} percent`}>
      <div className="fuel-head">
        <span className="fuel-label">Fuel</span>
        <span className="fuel-value">{c.toFixed(0)}%</span>
      </div>
      <div className="fuel-track">
        <div className="fuel-fill" style={{ width: `${c}%` }} />
        <div className="fuel-ticks">
          <i /><i /><i /><i />
        </div>
      </div>
      <div className="fuel-sub">
        {fuel.toFixed(0)} / {capacity.toFixed(0)} {specUnit(capacity)}
      </div>
    </div>
  )
}

function specUnit(capacity: number) {
  return capacity > 500 ? 'kg' : 'L'
}
