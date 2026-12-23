import type { FlightSnapshot } from './physics'

export type ApLateral = 'hdg' | 'nav'
export type ApVertical = 'alt' | 'vs'

export interface AutopilotState {
  engaged: boolean
  lateral: ApLateral
  vertical: ApVertical
  /** Selected heading bug, degrees magnetic-style (0 = north, clockwise). */
  headingBug: number
  targetAltFt: number
  targetVsFpm: number
}

export interface AutopilotConfig {
  maxVsFpm: number
  maxTurnRateDeg: number
  pitchGain: number
  pitchLimit: number
}

export interface ApOutput {
  pitch: number
  roll: number
  yaw: number
  targetHeadingDeg: number
  headingErrorDeg: number
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export function wrapDeg(d: number): number {
  let x = ((d % 360) + 360) % 360
  if (x > 180) x -= 360
  return x
}

/**
 * Lightweight heading / altitude autopilot. It only shapes the same control axes
 * a pilot uses (pitch, roll, yaw) and never touches the aircraft state directly,
 * so the normal flight physics remain the single source of truth.
 */
export class Autopilot {
  state: AutopilotState
  private cfg: AutopilotConfig
  private prevHeading: number | null = null
  private headingRate = 0

  constructor(cfg: AutopilotConfig, headingDeg: number, altFt: number) {
    this.cfg = cfg
    this.state = {
      engaged: false,
      lateral: 'hdg',
      vertical: 'alt',
      headingBug: ((headingDeg % 360) + 360) % 360,
      targetAltFt: Math.round(altFt / 100) * 100,
      targetVsFpm: 0,
    }
  }

  reset(headingDeg: number, altFt: number) {
    this.state.engaged = false
    this.state.lateral = 'hdg'
    this.state.vertical = 'alt'
    this.state.headingBug = ((headingDeg % 360) + 360) % 360
    this.state.targetAltFt = Math.round(altFt / 100) * 100
    this.state.targetVsFpm = 0
    this.prevHeading = null
    this.headingRate = 0
  }

  engage(altFt: number, headingDeg: number, vertical: ApVertical = 'alt') {
    this.state.engaged = true
    this.state.vertical = vertical
    this.state.targetAltFt = Math.round(altFt / 100) * 100
    this.state.headingBug = ((headingDeg % 360) + 360) % 360
    this.prevHeading = null
    this.headingRate = 0
    if (vertical === 'vs') this.state.targetVsFpm = 0
  }

  disengage() {
    this.state.engaged = false
  }

  nudgeHeading(delta: number) {
    this.state.headingBug = ((this.state.headingBug + delta) % 360 + 360) % 360
  }

  nudgeAltitude(delta: number) {
    this.state.targetAltFt = Math.max(0, Math.min(50000, this.state.targetAltFt + delta))
  }

  nudgeVs(delta: number) {
    this.state.targetVsFpm = clamp(this.state.targetVsFpm + delta, -3000, 3000)
    this.state.vertical = 'vs'
  }

  compute(snap: FlightSnapshot, navHeadingDeg: number | null, dt: number): ApOutput {
    const st = this.state
    // Heading rate estimate from the actual aircraft heading.
    if (this.prevHeading === null) this.prevHeading = snap.heading
    const dh = wrapDeg(snap.heading - this.prevHeading)
    this.prevHeading = snap.heading
    if (dt > 0) {
      const inst = dh / dt
      // Reject huge jumps (reset / teleport) rather than chasing them.
      if (Math.abs(inst) < 60) this.headingRate += (inst - this.headingRate) * 0.2
    }

    const targetHeadingDeg =
      st.lateral === 'nav' && navHeadingDeg !== null ? ((navHeadingDeg % 360) + 360) % 360 : st.headingBug
    const headingErrorDeg = wrapDeg(targetHeadingDeg - snap.heading)

    // Lateral: turn-rate command -> bank command -> aileron command.
    const turnCmd =
      Math.abs(headingErrorDeg) < 0.4 && Math.abs(this.headingRate) < 0.35
        ? 0
        : clamp(headingErrorDeg * 0.8, -this.cfg.maxTurnRateDeg, this.cfg.maxTurnRateDeg)
    const rateErr = turnCmd - this.headingRate
    const desiredBank = clamp(rateErr * 6.5, -25, 25)
    const roll = clamp((desiredBank - snap.roll) * 0.05, -0.75, 0.75)
    // Gentle into-turn rudder for coordination.
    const yaw = clamp((desiredBank / 25) * 0.18, -0.2, 0.2)

    // Vertical: altitude error -> target vertical speed -> pitch command.
    const altErr = st.targetAltFt - snap.altitude
    let desiredVs: number
    if (st.vertical === 'vs') desiredVs = st.targetVsFpm
    else desiredVs = Math.abs(altErr) < 15 ? 0 : clamp(altErr * 0.7, -this.cfg.maxVsFpm, this.cfg.maxVsFpm)
    const pitch = clamp((desiredVs - snap.vs) * this.cfg.pitchGain, -this.cfg.pitchLimit, this.cfg.pitchLimit)

    return { pitch, roll, yaw, targetHeadingDeg, headingErrorDeg }
  }
}

export function autopilotConfigFor(aircraftId: string): AutopilotConfig {
  if (aircraftId === 'b737') return { maxVsFpm: 1800, maxTurnRateDeg: 2.2, pitchGain: 0.0007, pitchLimit: 0.32 }
  if (aircraftId === 'f16') return { maxVsFpm: 3000, maxTurnRateDeg: 3.0, pitchGain: 0.0005, pitchLimit: 0.3 }
  return { maxVsFpm: 650, maxTurnRateDeg: 3.2, pitchGain: 0.0015, pitchLimit: 0.38 }
}
