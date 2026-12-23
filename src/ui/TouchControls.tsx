import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Simulator } from '../sim/Simulator'

interface Props {
  sim: Simulator | null
  throttle: number
  gearDown: boolean
  gearTransit: boolean
  flapIndex: number
  flapSteps: number
  hasAirbrake: boolean
  airbrakeOn: boolean
  brakeOn: boolean
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/**
 * On-screen controls for touch devices: a virtual yoke (drag down = nose up),
 * hold-to-yaw pads, a vertical throttle and system buttons.
 */
export function TouchControls({ sim, throttle, gearDown, gearTransit, flapIndex, flapSteps, hasAirbrake, airbrakeOn, brakeOn }: Props) {
  const stickRef = useRef<HTMLDivElement | null>(null)
  const thrRef = useRef<HTMLDivElement | null>(null)
  const input = useRef({ pitch: 0, roll: 0, yaw: 0, stickId: null as number | null, thrId: null as number | null })
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const [yawHeld, setYawHeld] = useState(0)
  const [stickActive, setStickActive] = useState(false)

  const push = () => {
    const s = input.current
    sim?.setTouchAxes(s.pitch, s.roll, s.yaw)
  }

  useEffect(() => {
    const s = input.current
    return () => {
      sim?.setTouchAxes(0, 0, 0)
      s.pitch = 0
      s.roll = 0
      s.yaw = 0
    }
  }, [sim])

  /* ------------------------------ Virtual yoke ------------------------------ */
  const stickMove = (clientX: number, clientY: number) => {
    const el = stickRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const radius = r.width / 2 - 16
    let nx = (clientX - (r.left + r.width / 2)) / radius
    let ny = (clientY - (r.top + r.height / 2)) / radius
    const mag = Math.hypot(nx, ny)
    if (mag > 1) {
      nx /= mag
      ny /= mag
    }
    // Drag down = pull back = nose up. Drag right = roll right.
    input.current.pitch = ny
    input.current.roll = nx
    setKnob({ x: nx * radius, y: ny * radius })
    push()
  }

  const onStickDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (input.current.stickId !== null) return
    input.current.stickId = e.pointerId
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    setStickActive(true)
    stickMove(e.clientX, e.clientY)
  }
  const onStickMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (input.current.stickId !== e.pointerId) return
    stickMove(e.clientX, e.clientY)
  }
  const onStickUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (input.current.stickId !== e.pointerId) return
    input.current.stickId = null
    input.current.pitch = 0
    input.current.roll = 0
    setKnob({ x: 0, y: 0 })
    setStickActive(false)
    push()
  }

  /* --------------------------------- Yaw ---------------------------------- */
  const yawDown = (dir: number) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    input.current.yaw = dir
    setYawHeld(dir)
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    push()
  }
  const yawUp = (dir: number) => () => {
    if (input.current.yaw !== dir) return
    input.current.yaw = 0
    setYawHeld(0)
    push()
  }

  /* ------------------------------- Throttle -------------------------------- */
  const thrSet = (clientY: number) => {
    const el = thrRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const v = clamp(1 - (clientY - (r.top + 10)) / (r.height - 20), 0, 1)
    sim?.setThrottle(v)
  }
  const onThrDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    input.current.thrId = e.pointerId
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    thrSet(e.clientY)
  }
  const onThrMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (input.current.thrId !== e.pointerId) return
    thrSet(e.clientY)
  }
  const onThrUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (input.current.thrId === e.pointerId) input.current.thrId = null
  }

  return (
    <div className="touch-layer" aria-label="Touch flight controls">
      {/* Virtual yoke */}
      <div
        ref={stickRef}
        className={`touch-stick ${stickActive ? 'is-active' : ''}`}
        onPointerDown={onStickDown}
        onPointerMove={onStickMove}
        onPointerUp={onStickUp}
        onPointerCancel={onStickUp}
        role="slider"
        aria-label="Pitch and roll joystick"
        aria-valuetext={`Pitch ${(input.current.pitch * 100).toFixed(0)}%, roll ${(input.current.roll * 100).toFixed(0)}%`}
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={Math.round(knob.y)}
      >
        <span className="stick-ring" aria-hidden="true" />
        <span className="stick-cross" aria-hidden="true" />
        <span className="stick-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
        <span className="touch-label">Yoke</span>
      </div>

      {/* Yaw pads + systems */}
      <div className="touch-cluster">
        <div className="touch-yaw">
          <button
            type="button"
            className={`touch-round ${yawHeld === -1 ? 'is-active' : ''}`}
            onPointerDown={yawDown(-1)}
            onPointerUp={yawUp(-1)}
            onPointerCancel={yawUp(-1)}
            onPointerLeave={yawUp(-1)}
            aria-label="Yaw left"
          >
            ◀
          </button>
          <span className="touch-label">Rudder</span>
          <button
            type="button"
            className={`touch-round ${yawHeld === 1 ? 'is-active' : ''}`}
            onPointerDown={yawDown(1)}
            onPointerUp={yawUp(1)}
            onPointerCancel={yawUp(1)}
            onPointerLeave={yawUp(1)}
            aria-label="Yaw right"
          >
            ▶
          </button>
        </div>
        <div className="touch-pad">
          <button type="button" className={`touch-btn ${gearDown ? 'is-on' : ''} ${gearTransit ? 'is-warn' : ''}`} onClick={() => sim?.toggleGear()}>
            Gear
            <small>{gearTransit ? 'Moving' : gearDown ? 'Down' : 'Up'}</small>
          </button>
          <button type="button" className="touch-btn" onClick={() => sim?.cycleCamera()}>
            Camera
            <small>View</small>
          </button>
          <button type="button" className="touch-btn" onClick={() => sim?.flapsUp()} disabled={flapIndex <= 0}>
            Flaps <small>Up</small>
          </button>
          <button type="button" className="touch-btn" onClick={() => sim?.flapsDown()} disabled={flapIndex >= flapSteps}>
            Flaps <small>Down {flapIndex}/{flapSteps}</small>
          </button>
          {hasAirbrake && (
            <button type="button" className={`touch-btn ${airbrakeOn ? 'is-on' : ''}`} onClick={() => sim?.toggleAirbrake()}>
              Spoiler
              <small>{airbrakeOn ? 'Out' : 'Stowed'}</small>
            </button>
          )}
          <button type="button" className={`touch-btn ${brakeOn ? 'is-on' : ''}`} onClick={() => sim?.toggleBrake()}>
            Brake
            <small>{brakeOn ? 'Set' : 'Off'}</small>
          </button>
        </div>
      </div>

      {/* Throttle */}
      <div
        ref={thrRef}
        className="touch-throttle"
        onPointerDown={onThrDown}
        onPointerMove={onThrMove}
        onPointerUp={onThrUp}
        onPointerCancel={onThrUp}
        role="slider"
        aria-label="Throttle"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(throttle * 100)}
      >
        <span className="touch-thr-val">{Math.round(throttle * 100)}%</span>
        <div className="touch-thr-track">
          <div className="touch-thr-fill" style={{ height: `${throttle * 100}%` }} />
          <div className="touch-thr-handle" style={{ bottom: `calc(${throttle * 100}% - 7px)` }} />
        </div>
        <span className="touch-label">Throttle</span>
      </div>
    </div>
  )
}
