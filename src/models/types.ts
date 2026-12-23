import type { Group, Object3D } from 'three'

export interface ModelControlState {
  aileron: number
  elevator: number
  rudder: number
  flap: number
  gear: number
  propAngle: number
  throttle: number
  afterburner: number
  airbrakeVisual: number
  brake: boolean
  time: number
  /** Live flight data for aircraft that render an internal HUD (optional). */
  ias?: number
  altitude?: number
  heading?: number
  pitch?: number
  roll?: number
  vs?: number
  gForce?: number
}

export interface AircraftModel {
  group: Group
  /** local camera anchor for the pilot's eye (relative to model origin) */
  cameraAnchor: Object3D
  update(state: ModelControlState, dt: number): void
  setCockpitMode(inside: boolean): void
  dispose(): void
}
