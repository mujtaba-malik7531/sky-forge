import {
  ACESFilmicToneMapping,
  Box3,
  Euler,
  Matrix4,
  PCFShadowMap,
  PerspectiveCamera,
  PointLight,
  Quaternion,
  Scene,
  SpotLight,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three'
import { getAircraft, type AircraftId, type AircraftSpec } from '../data/aircraft'
import type { AirportId } from '../data/airports'
import { getRoute, routeToLocal, type SimulatorRoute } from '../data/routes'
import type { WeatherId } from '../data/weather'
import { Autopilot, autopilotConfigFor, wrapDeg, type ApLateral, type ApVertical, type AutopilotState } from './Autopilot'
import { buildAircraft } from '../models'
import type { AircraftModel } from '../models/types'
import { AudioEngine } from './AudioEngine'
import { InputManager, type SimAction } from './Input'
import { FlightPhysics, type ControlInputs, type FlightEnvironment, type FlightSnapshot, type LandingReport } from './physics'
import { getTask, TaskRunner, type TaskState } from './tasks'
import { QUALITY_PRESETS, World, type QualityLevel } from '../world/World'
import type { GameSettings } from '../settings'

export type CameraMode = 'cockpit' | 'chase' | 'orbit' | 'free'
export const CAMERA_MODES: CameraMode[] = ['cockpit', 'chase', 'orbit', 'free']
export const CAMERA_LABELS: Record<CameraMode, string> = {
  cockpit: 'Cockpit',
  chase: 'Chase',
  orbit: 'Orbit',
  free: 'Free drone',
}

export interface SimConfig {
  aircraftId: AircraftId
  airportId: AirportId
  weatherId: WeatherId
  hour: number
  quality: QualityLevel
  taskId?: string | null
  /** Optional predefined simulator route (see src/data/routes.ts). */
  routeId?: string | null
}

export type PauseReason = 'user' | 'debrief' | null

export interface GuidanceWaypoint {
  name: string
  kind: 'airport' | 'enroute'
  x: number
  z: number
  lat: number
  lon: number
}

export interface GuidanceInfo {
  routeId: string
  routeName: string
  from: string
  to: string
  waypointName: string
  waypointIndex: number
  waypointCount: number
  /** Distance to the active waypoint, nautical miles. */
  distanceNm: number
  /** Current bearing to the active waypoint, degrees. */
  bearingDeg: number
  eteMin: number
  etaLabel: string
  totalNm: number
  remainingNm: number
  flownNm: number
  complete: boolean
  waypoints: GuidanceWaypoint[]
}

/** Session data handed to the app when the pilot exits the simulator. */
export interface FlightSummary {
  aircraftId: AircraftId
  airportId: AirportId
  from: string
  to: string | null
  routeId: string | null
  routeName: string | null
  mode: string
  taskId: string | null
  durationSec: number
  distanceNm: number
  landings: number
  bestLanding: number
  routeComplete: boolean
  crashed: boolean
  hour: number
}

export interface SimPerf {
  fpsAvg: number
  fpsLow1: number
  frameMs: number
  /** Main-thread time spent on input, physics, environment and camera updates. */
  cpuMs: number
  /** GPU time from EXT_disjoint_timer_query_webgl2 when the driver exposes it. */
  gpuMs: number | null
  heapMb: number | null
  drawCalls: number
  triangles: number
  points: number
  geometries: number
  textures: number
  programs: number
  chunks: number
  clouds: number
  trees: number
  rainDrops: number
}

export interface SimTelemetry {
  snap: FlightSnapshot
  cameraMode: CameraMode
  paused: boolean
  pauseReason: PauseReason
  fps: number
  perf: SimPerf
  taskId: string | null
  taskState: TaskState | null
  autopilot: AutopilotState
  /** NAV is selectable only while an active route has a remaining waypoint. */
  navAvailable: boolean
  guidance: GuidanceInfo | null
  flightElapsed: number
  engineRunning: boolean
  gearTargetDown: boolean
  flapIndex: number
  airbrakeOn: boolean
  brakeOn: boolean
  headingDeg: number
  hour: number
  quality: QualityLevel
  renderScale: number
}

export interface SimEvents {
  onTelemetry(t: SimTelemetry): void
  onToast(text: string, tone?: 'info' | 'good' | 'warn'): void
  onEvent(e: SimUiEvent): void
  onLanding(report: LandingReport): void
  onTaskComplete(state: TaskState): void
}

export type SimUiEvent =
  | { type: 'camera'; mode: CameraMode }
  | { type: 'paused'; paused: boolean; reason: PauseReason }
  | { type: 'hud' }
  | { type: 'help' }
  | { type: 'crash'; reason: string }
  | { type: 'takeoff' }
  | { type: 'reset' }

const GEAR_H = new Map<AircraftId, { dist: number; height: number; lookAhead: number; stiff: number }>([
  ['c172', { dist: 15, height: 4.4, lookAhead: 8, stiff: 4.6 }],
  ['b737', { dist: 68, height: 17, lookAhead: 26, stiff: 2.4 }],
  ['f16', { dist: 25, height: 5.6, lookAhead: 14, stiff: 5.2 }],
])
const ORBIT_R = new Map<AircraftId, number>([['c172', 16], ['b737', 70], ['f16', 23]])

function audioSettings(s: GameSettings) {
  return {
    master: s.masterVolume,
    engine: s.engineVolume,
    environment: s.environmentVolume,
    cockpit: s.cockpitVolume,
    effects: s.effectsVolume,
    warning: s.warningVolume,
  }
}

const FIXED_DT = 1 / 120
/** Maximum physics steps per rendered frame; longer hitches drop simulated time instead of spiralling. */
const MAX_STEPS = 30
/** Hard cap for a single frame's delta so tab switches do not fast-forward the flight. */
const MAX_FRAME_DT = 0.25

export class Simulator {
  private canvas: HTMLCanvasElement
  private config: SimConfig
  private events: SimEvents
  private spec: AircraftSpec
  private renderer: WebGLRenderer
  private scene: Scene
  private camera: PerspectiveCamera
  private world: World
  private model: AircraftModel
  private physics: FlightPhysics
  private input: InputManager
  private audio: AudioEngine
  private runner: TaskRunner | null = null
  private autopilot: Autopilot
  private route: SimulatorRoute | null = null
  private routeWp: GuidanceWaypoint[] = []
  private wpIndex = 1
  private routeComplete = false
  private flownMeters = 0
  private landingCount = 0
  private bestLandingScore = 0
  private guidance: GuidanceInfo | null = null
  private apPitch = 0
  private apRoll = 0
  private apYaw = 0

  private settings: GameSettings
  private raf = 0
  private lastTime = 0
  private disposed = false
  private telemetryTimer = 0

  // flight state
  physicsPaused = false
  pauseReason: PauseReason = null
  private engineOn = true
  private gearDown = true
  private flapIndex = 0
  private airbrakeOn = false
  private brakeLatch = false
  private propAngle = 0
  private flightElapsed = 0
  private hour: number
  private wind = new Vector3()
  private env: FlightEnvironment
  private windFromDeg: number
  private gustSpeed = 0
  private accumulator = 0
  private crashNotified = false
  private taskCompleteNotified = false
  private takeoffCount = 0
  private landingPaused = false

  // camera state
  private cameraMode: CameraMode = 'chase'
  private camBlend = 1
  private blendPos = new Vector3()
  private blendQuat = new Quaternion()
  private chasePos = new Vector3()
  private chaseInit = false
  private orbitYaw = 0
  private orbitPitch = 0.2
  private orbitZoom = 1
  private orbitLastInput = -10
  private headYaw = 0
  private headPitch = 0
  private wheelZoom = 1
  private tmpV = new Vector3()
  private tmpV2 = new Vector3()
  private tmpQ = new Quaternion()
  private tmpE = new Euler(0, 0, 0, 'YXZ')
  private lookTarget = new Vector3()
  private aimMat = new Matrix4()
  private dPos = new Vector3()
  private dQuat = new Quaternion()
  private focusPos = new Vector3()
  private shakeT = 0
  private shakeAmp = 0
  // Interpolated render pose (physics previous -> current), never fed back into physics.
  private renderPos = new Vector3()
  private renderQuat = new Quaternion()
  private renderAlpha = 0

  // perf
  private renderScale = 1
  private baseDpr = 1
  private fps = 60
  private frames = 0
  private fpsClock = 0
  private adaptClock = 0
  private frameSamples = new Float32Array(180)
  private frameSampleCount = 0
  private frameSampleIdx = 0
  private frameMsAvg = 16.7
  private fpsAvg = 60
  private fpsLow1 = 60
  private cpuMs = 0
  private heapMb: number | null = null
  private gpuMs: number | null = null
  private gpuExt: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null
  private gpuPending: WebGLQuery | null = null
  private gpuActive: WebGLQuery | null = null

  private cockpitLight: PointLight
  private landingLight: SpotLight
  private resizeObs: ResizeObserver | null = null
  private removeAudioGesture: (() => void) | null = null
  private removePauseKey: (() => void) | null = null

  constructor(canvas: HTMLCanvasElement, config: SimConfig, settings: GameSettings, events: SimEvents) {
    this.canvas = canvas
    this.config = config
    this.settings = { ...settings }
    this.events = events
    this.spec = getAircraft(config.aircraftId)
    this.hour = config.hour

    const preset = QUALITY_PRESETS[config.quality]
    this.baseDpr = Math.min(window.devicePixelRatio || 1, preset.dprCap)

    this.renderer = new WebGLRenderer({
      canvas,
      antialias: preset.antialias,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    })
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.6
    this.renderer.shadowMap.enabled = preset.shadows
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.setPixelRatio(this.baseDpr)

    // Optional GPU timing (Chrome exposes this on many discrete GPUs; absent elsewhere).
    try {
      const gl = this.renderer.getContext() as WebGL2RenderingContext
      if (gl && typeof gl.getExtension === 'function') {
        const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
        if (ext) this.gpuExt = ext as unknown as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }
      }
    } catch {
      this.gpuExt = null
    }

    this.scene = new Scene()
    this.camera = new PerspectiveCamera(58, 1, 0.25, 32000)

    this.world = new World(this.scene, this.renderer, {
      airportId: config.airportId,
      weatherId: config.weatherId,
      hour: config.hour,
      quality: config.quality,
    })

    this.model = buildAircraft(config.aircraftId)
    this.scene.add(this.model.group)

    // Aircraft lights. The landing light sits just ahead of the nose so its cone
    // never spills back onto the cabin interior (the 737's long nose otherwise sits behind it).
    const bounds = new Box3().setFromObject(this.model.group)
    const noseZ = bounds.min.z
    this.cockpitLight = new PointLight('#ffd6a0', 0, 4.5, 2)
    this.cockpitLight.position.set(0, this.spec.cockpitEye.y + 0.25, this.spec.cockpitEye.z + 0.2)
    this.model.group.add(this.cockpitLight)

    this.landingLight = new SpotLight('#fff3dd', 0, 380, 0.5, 0.65, 1.4)
    this.landingLight.position.set(0, -this.spec.gearHeight * 0.55, noseZ + 0.15)
    this.landingLight.target.position.set(0, -5.5, noseZ - 60)
    this.model.group.add(this.landingLight, this.landingLight.target)

    this.physics = new FlightPhysics(this.spec)

    // Optional predefined simulator route. It must start at the selected airfield.
    this.route = config.routeId ? getRoute(config.routeId) : null
    if (this.route && this.route.from !== config.airportId) this.route = null
    if (this.route) this.routeWp = routeToLocal(this.route, this.world.airport.lat, this.world.airport.lon)
    const spawnAltFt =
      (this.world.groundHeight(this.world.airportBuild.spawn.x, this.world.airportBuild.spawn.z) + this.spec.gearHeight) * 3.28084
    this.autopilot = new Autopilot(autopilotConfigFor(this.spec.id), this.world.airportBuild.runway.heading, spawnAltFt)

    const task = getTask(config.taskId ?? undefined)
    this.runner = task ? new TaskRunner(task, this.world.airport, this.world.airportBuild.runway) : null

    const h = this.world.airportBuild.runway.heading
    this.windFromDeg = h + (this.world.weather.id === 'clear' ? 14 : 26)

    this.env = {
      wind: this.wind,
      turbulence: this.world.weather.turbulence,
      time: 0,
      groundHeight: this.world.groundHeight,
      runway: this.world.airportBuild.runway,
    }

    this.audio = new AudioEngine(this.spec, this.world.weather, audioSettings(settings))

    this.input = new InputManager(
      canvas,
      {
        sensitivity: settings.sensitivity,
        invertPitch: settings.invertPitch,
        invertRoll: settings.invertRoll,
        invertYaw: settings.invertYaw,
        enabled: true,
      },
      { onAction: (a) => this.handleAction(a) },
    )

    // hover/ARIA
    canvas.tabIndex = 0
    canvas.setAttribute('aria-label', '3D flight simulator view')

    this.orbitYaw = -(h * Math.PI) / 180 + 0.6
    this.orbitPitch = 0.2
    this.resetFlight(true)

    // Resize
    this.resize()
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(() => this.resize())
      this.resizeObs.observe(canvas)
    }
    window.addEventListener('resize', this.resize)

    // Start audio on the first gesture (Start Flight click usually precedes construction)
    void this.audio.start()
    const startAudio = () => {
      void this.audio.start()
    }
    window.addEventListener('pointerdown', startAudio)
    window.addEventListener('keydown', startAudio)
    this.removeAudioGesture = () => {
      window.removeEventListener('pointerdown', startAudio)
      window.removeEventListener('keydown', startAudio)
    }

    // Single source of truth for P/Escape: toggles the user pause menu and keeps
    // working while the simulation (and the main input layer) is disabled.
    const onPauseKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' && e.code !== 'KeyP') return
      if (e.repeat) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      if (this.physicsPaused) {
        if (this.pauseReason === 'user') {
          e.preventDefault()
          this.setPaused(false)
        }
      } else if (!this.physics.crashed) {
        e.preventDefault()
        this.setPaused(true, 'user')
      }
    }
    window.addEventListener('keydown', onPauseKey)
    this.removePauseKey = () => window.removeEventListener('keydown', onPauseKey)

    this.lastTime = performance.now()
    this.raf = requestAnimationFrame(this.frame)
    // Dev-only handle used by the automated flight tests (stripped from production builds).
    if (import.meta.env.DEV) (window as unknown as { __skyforgeSim?: Simulator }).__skyforgeSim = this
  }

  /* ------------------------------------------------------------------ */
  /* Public API                                                          */
  /* ------------------------------------------------------------------ */

  getSnapshot(): FlightSnapshot {
    return this.physics.snapshot(this.env)
  }

  getTaskState(): TaskState | null {
    return this.runner ? this.runner.getState() : null
  }

  setThrottle(v: number) {
    const clamped = Math.max(0, Math.min(1, v))
    this.input.setThrottle(clamped)
  }

  nudgeThrottle(delta: number) {
    this.input.setThrottle(Math.max(0, Math.min(1, this.input.throttle + delta)))
  }

  getThrottle() {
    return this.input.throttle
  }

  setTouchAxes(pitch: number, roll: number, yaw: number) {
    this.input.setVirtual(pitch, roll, yaw)
  }

  toggleGear() {
    const onGround = this.physics.onGround
    if (this.gearDown) {
      if (onGround) {
        this.events.onToast('Weight on wheels: cannot retract gear', 'warn')
        this.audio.playClunk('click')
        return
      }
      this.gearDown = false
      this.events.onToast('Landing gear: UP', 'info')
      this.audio.playClunk('gear')
    } else {
      this.gearDown = true
      this.events.onToast('Landing gear: DOWN', 'good')
      this.audio.playClunk('gear')
    }
  }

  flapsUp() {
    if (this.flapIndex > 0) {
      this.flapIndex--
      this.audio.playClunk('flaps')
      this.events.onToast(this.flapIndex === 0 ? 'Flaps UP' : `Flaps ${this.flapIndex}/${this.spec.flapSteps}`, 'info')
    }
  }

  flapsDown() {
    if (this.flapIndex < this.spec.flapSteps) {
      this.flapIndex++
      this.audio.playClunk('flaps')
      this.events.onToast(`Flaps ${this.flapIndex}/${this.spec.flapSteps}`, 'info')
    }
  }

  toggleAirbrake() {
    if (!this.spec.hasAirbrake) {
      this.events.onToast(`${this.spec.shortName} has no speedbrake`, 'warn')
      this.audio.playClunk('click')
      return
    }
    this.airbrakeOn = !this.airbrakeOn
    this.audio.playClunk('click')
    this.events.onToast(this.airbrakeOn ? 'Speedbrake: EXTENDED' : 'Speedbrake: STOWED', 'info')
  }

  toggleBrake() {
    this.brakeLatch = !this.brakeLatch
    this.audio.playClunk('click')
    this.events.onToast(this.brakeLatch ? 'Parking brake: SET' : 'Parking brake: RELEASED', 'info')
  }

  toggleEngine() {
    if (this.physics.crashed) return
    this.engineOn = !this.engineOn
    this.audio.playClunk('click')
    this.events.onToast(this.engineOn ? 'Engine: START' : 'Engine: SHUT DOWN', this.engineOn ? 'good' : 'warn')
  }

  setCamera(mode: CameraMode) {
    if (mode === this.cameraMode) return
    this.blendPos.copy(this.camera.position)
    this.blendQuat.copy(this.camera.quaternion)
    this.camBlend = 0
    this.cameraMode = mode
    this.model.setCockpitMode(mode === 'cockpit')
    if (mode === 'orbit' || mode === 'free') {
      const h = this.physics.getHeadingDeg()
      this.orbitYaw = (-h * Math.PI) / 180 + (mode === 'free' ? 1.15 : 0.55)
      this.orbitLastInput = this.flightElapsed
    }
    if (mode === 'chase') this.chaseInit = false
    this.events.onEvent({ type: 'camera', mode })
    this.events.onToast(`Camera: ${CAMERA_LABELS[mode]}`, 'info')
    this.audio.playClunk('click')
  }

  cycleCamera() {
    const i = CAMERA_MODES.indexOf(this.cameraMode)
    this.setCamera(CAMERA_MODES[(i + 1) % CAMERA_MODES.length])
  }

  setPaused(paused: boolean, reason: PauseReason = 'user') {
    if (this.physicsPaused === paused) {
      if (paused && this.pauseReason !== reason) this.pauseReason = reason
      return
    }
    this.physicsPaused = paused
    this.pauseReason = paused ? reason : null
    this.input.setEnabled(!paused)
    this.audio.setPaused(paused)
    if (!paused) {
      this.lastTime = performance.now()
      this.accumulator = 0
      this.landingPaused = false
    }
    this.events.onEvent({ type: 'paused', paused, reason: this.pauseReason })
    this.pushTelemetry()
  }

  togglePauseMenu() {
    if (this.physicsPaused) {
      if (this.pauseReason === 'user') this.setPaused(false)
    } else {
      this.setPaused(true, 'user')
    }
  }

  resumeFromDebrief() {
    if (this.physicsPaused && this.pauseReason === 'debrief') this.setPaused(false)
  }

  /* ------------------------------------------------------------------ */
  /* Route guidance & autopilot                                          */
  /* ------------------------------------------------------------------ */

  /** Bearing from the aircraft to the active route waypoint, degrees. */
  private bearingToActiveWp(): number {
    const wp = this.routeWp[Math.min(this.wpIndex, this.routeWp.length - 1)]
    const p = this.physics.position
    return ((Math.atan2(wp.x - p.x, -(wp.z - p.z)) * 180) / Math.PI + 360) % 360
  }

  private updateRouteProgress() {
    const p = this.physics.position
    while (this.wpIndex < this.routeWp.length) {
      const wp = this.routeWp[this.wpIndex]
      const last = this.wpIndex === this.routeWp.length - 1
      const radius = last ? 2600 : 1700
      if (Math.hypot(wp.x - p.x, wp.z - p.z) > radius) break
      if (last) {
        this.routeComplete = true
        this.wpIndex = this.routeWp.length - 1
        this.events.onToast(`Route complete: ${this.route?.to ?? ''}`, 'good')
        this.audio.playChime(true)
        break
      }
      this.wpIndex++
      this.events.onToast(`Direct ${this.routeWp[this.wpIndex].name}`, 'info')
    }
  }

  private buildGuidance(snap: FlightSnapshot): GuidanceInfo | null {
    if (!this.route || !this.routeWp.length) return null
    const lastIdx = this.routeWp.length - 1
    const idx = Math.min(this.wpIndex, lastIdx)
    const wp = this.routeWp[idx]
    const dist = (a: GuidanceWaypoint, x: number, z: number) => Math.hypot(a.x - x, a.z - z)
    let remainingM = this.routeComplete ? 0 : dist(wp, snap.x, snap.z)
    for (let i = idx; i < lastIdx; i++) remainingM += dist(this.routeWp[i], this.routeWp[i + 1].x, this.routeWp[i + 1].z)
    if (remainingM < 0) remainingM = 0
    const remainingNm = remainingM / 1852
    const cruiseKt = Math.max(40, this.spec.cruiseSpeed * 1.94384)
    const eteMin = this.routeComplete ? 0 : (remainingNm / cruiseKt) * 60
    const etaHour = (((this.hour + eteMin / 60) % 24) + 24) % 24
    const hh = Math.floor(etaHour)
    const mm = Math.floor((etaHour - hh) * 60)
    const bearing = this.routeComplete ? ((Math.atan2(wp.x - snap.x, -(wp.z - snap.z)) * 180) / Math.PI + 360) % 360 : this.bearingToActiveWp()
    return {
      routeId: this.route.id,
      routeName: this.route.name,
      from: this.route.from,
      to: this.route.to,
      waypointName: this.routeComplete ? `${wp.name} (arrived)` : wp.name,
      waypointIndex: idx,
      waypointCount: this.routeWp.length,
      distanceNm: this.routeComplete ? 0 : dist(wp, snap.x, snap.z) / 1852,
      bearingDeg: bearing,
      eteMin,
      etaLabel: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
      totalNm: this.route.distanceNm,
      remainingNm,
      flownNm: this.flownMeters / 1852,
      complete: this.routeComplete,
      waypoints: this.routeWp,
    }
  }

  setAutopilot(on: boolean) {
    if (this.physics.crashed) return
    if (on) {
      if (this.physics.onGround) {
        this.events.onToast('Autopilot: airborne only. Take off or start a flight task', 'warn')
        return
      }
      if (this.autopilot.state.engaged) return
      const snap = this.physics.snapshot(this.env)
      this.autopilot.engage(snap.altitude, snap.heading)
      this.events.onToast(`Autopilot on: ${this.autopilot.state.lateral.toUpperCase()} + ALT ${Math.round(this.autopilot.state.targetAltFt)} ft`, 'good')
      this.audio.playClunk('click')
    } else if (this.autopilot.state.engaged) {
      this.autopilot.disengage()
      this.events.onToast('Autopilot off: manual control', 'info')
      this.audio.playClunk('click')
    }
  }

  toggleAutopilot() {
    this.setAutopilot(!this.autopilot.state.engaged)
  }

  setApLateral(mode: ApLateral) {
    if (mode === 'nav' && !(this.route && !this.routeComplete)) {
      this.events.onToast('NAV armed needs an active route with a remaining waypoint', 'warn')
      return
    }
    this.autopilot.state.lateral = mode
    if (mode === 'nav' && this.route) {
      const wp = this.routeWp[Math.min(this.wpIndex, this.routeWp.length - 1)]
      this.events.onToast(`Autopilot NAV: tracking ${wp.name}`, 'info')
    } else {
      this.events.onToast(`Autopilot lateral: heading ${Math.round(this.autopilot.state.headingBug)}°`, 'info')
    }
  }

  cycleApLateral() {
    if (this.autopilot.state.lateral === 'hdg') this.setApLateral('nav')
    else this.setApLateral('hdg')
  }

  setApVertical(mode: ApVertical) {
    this.autopilot.state.vertical = mode
    if (mode === 'alt') {
      const snap = this.physics.snapshot(this.env)
      this.autopilot.state.targetAltFt = Math.round(snap.altitude / 100) * 100
      this.events.onToast(`Autopilot altitude hold: ${this.autopilot.state.targetAltFt} ft`, 'info')
    } else {
      this.autopilot.state.targetVsFpm = 0
      this.events.onToast('Autopilot vertical speed: 0 fpm', 'info')
    }
  }

  cycleApVertical() {
    this.setApVertical(this.autopilot.state.vertical === 'alt' ? 'vs' : 'alt')
  }

  apNudgeHeading(delta: number) {
    this.autopilot.nudgeHeading(delta)
    this.events.onToast(`Heading bug ${Math.round(this.autopilot.state.headingBug)}°`, 'info')
  }

  apNudgeAltitude(delta: number) {
    this.autopilot.nudgeAltitude(delta)
  }

  apNudgeVs(delta: number) {
    this.autopilot.nudgeVs(delta)
  }

  /** Data handed back to the app for the local pilot log when leaving the sim. */
  getFlightSummary(): FlightSummary {
    return {
      aircraftId: this.spec.id,
      airportId: this.config.airportId,
      from: this.world.airport.icao,
      to: this.route ? this.route.to : null,
      routeId: this.route?.id ?? null,
      routeName: this.route?.name ?? null,
      mode: this.runner?.task.mode ?? 'free',
      taskId: this.config.taskId ?? null,
      durationSec: this.flightElapsed,
      distanceNm: this.flownMeters / 1852,
      landings: this.landingCount,
      bestLanding: this.bestLandingScore,
      routeComplete: this.routeComplete,
      crashed: this.physics.crashed,
      hour: this.hour,
    }
  }

  resetFlight(initial = false) {
    const spec = this.spec
    const rw = this.world.airportBuild.runway
    const h = rw.heading
    const hRad = (h * Math.PI) / 180
    const task = this.runner?.task ?? null
    const air = task?.airborne

    this.engineOn = true
    this.gearDown = true
    this.airbrakeOn = false
    this.brakeLatch = false
    this.flapIndex = 0
    this.crashNotified = false
    this.taskCompleteNotified = false
    this.landingPaused = false
    this.takeoffCount = 0
    this.flightElapsed = 0
    this.propAngle = 0
    this.accumulator = 0
    this.shakeT = 0
    this.shakeAmp = 0
    this.headYaw = 0
    this.headPitch = 0

    const forward = new Vector3(Math.sin(hRad), 0, -Math.cos(hRad))

    if (air) {
      const D = air.distanceFromThresholdM ?? 3600
      const along = rw.length / 2 + D
      const px = -forward.x * along
      const pz = -forward.z * along
      const gy = this.world.groundHeight(px, pz)
      const py = gy + air.aglFt * 0.3048 + spec.gearHeight
      const speed = air.speedKt * 0.514444
      // Airborne task start: the model knows it is not on the ground, so no
      // spurious takeoff or touchdown event fires on the first physics step.
      this.physics.reset(new Vector3(px, py, pz), h, speed, true, true, false)
      const throttle = 0.62
      const flaps = air.flaps ?? 0
      this.physics.throttle = throttle
      this.physics.flapTarget = flaps
      this.physics.flapPosition = flaps
      this.physics.gearTarget = 1
      this.physics.gearPosition = 1
      this.physics.rpm = spec.idleRpm + throttle * (spec.maxRpm - spec.idleRpm)
      this.input.setThrottle(throttle)
      this.flapIndex = Math.round(flaps * spec.flapSteps)
      this.brakeLatch = false
    } else {
      const spawn = this.world.airportBuild.spawn
      // Spawn height comes from the same ground function physics uses, so the
      // undercarriage starts exactly on the surface with no settle-jump.
      const gy = this.world.groundHeight(spawn.x, spawn.z)
      this.physics.reset(new Vector3(spawn.x, gy + spec.gearHeight, spawn.z), h, 0, true, false, false)
      this.input.setThrottle(0)
      this.flapIndex = 0
      this.brakeLatch = false
    }

    this.wpIndex = 1
    this.routeComplete = false
    this.flownMeters = 0
    this.landingCount = 0
    this.bestLandingScore = 0
    this.apPitch = 0
    this.apRoll = 0
    this.apYaw = 0
    this.autopilot.reset(h, this.physics.position.y * 3.28084)
    this.guidance = this.buildGuidance(this.physics.snapshot(this.env))

    if (!initial) {
      this.runner = task ? new TaskRunner(task, this.world.airport, this.world.airportBuild.runway) : null
      this.events.onEvent({ type: 'reset' })
    }
    this.landingPaused = false
    this.chaseInit = false
    this.orbitPitch = 0.2
    this.orbitZoom = 1
    this.wheelZoom = 1
    this.camBlend = 1

    this.computeWind()
    this.updateRenderPose(1)

    if (!initial && this.physicsPaused) {
      this.physicsPaused = false
      this.pauseReason = null
      this.input.setEnabled(true)
      this.audio.setPaused(false)
      this.events.onEvent({ type: 'paused', paused: false, reason: null })
    }

    this.syncModel(0)
    this.pushTelemetry()
  }

  setSettings(settings: GameSettings) {
    this.settings = { ...settings }
    this.input.setSettings({
      sensitivity: settings.sensitivity,
      invertPitch: settings.invertPitch,
      invertRoll: settings.invertRoll,
      invertYaw: settings.invertYaw,
      enabled: !this.physicsPaused,
    })
    this.audio.setSettings(audioSettings(settings))
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    if (import.meta.env.DEV) {
      const w = window as unknown as { __skyforgeSim?: Simulator }
      if (w.__skyforgeSim === this) delete w.__skyforgeSim
    }
    cancelAnimationFrame(this.raf)
    this.resizeObs?.disconnect()
    window.removeEventListener('resize', this.resize)
    this.removeAudioGesture?.()
    this.removePauseKey?.()
    this.input.dispose()
    this.audio.dispose()
    this.model.dispose()
    this.world.dispose()
    this.scene.remove(this.model.group)
    this.cockpitLight.dispose?.()
    this.landingLight.dispose?.()
    this.renderer.dispose()
    // Do not call forceContextLoss() here: React StrictMode remounts the screen
    // on the same canvas, and a deliberately lost context cannot be recreated.
  }

  /* ------------------------------------------------------------------ */
  /* Input actions                                                       */
  /* ------------------------------------------------------------------ */
  private handleAction(action: SimAction) {
    if (this.physics.crashed && action !== 'pause' && action !== 'reset' && action !== 'help' && action !== 'hud') return
    switch (action) {
      case 'gear':
        this.toggleGear()
        break
      case 'flapsUp':
        this.flapsUp()
        break
      case 'flapsDown':
        this.flapsDown()
        break
      case 'airbrake':
        this.toggleAirbrake()
        break
      case 'camera':
        this.cycleCamera()
        break
      case 'pause':
        this.togglePauseMenu()
        break
      case 'hud':
        this.events.onEvent({ type: 'hud' })
        break
      case 'engine':
        this.toggleEngine()
        break
      case 'help':
        this.events.onEvent({ type: 'help' })
        break
      case 'reset':
        this.resetFlight()
        this.events.onToast('Flight repositioned', 'info')
        break
      case 'brake':
        this.toggleBrake()
        break
      case 'apMaster':
        this.toggleAutopilot()
        break
      case 'apLateral':
        this.cycleApLateral()
        break
      case 'apVertical':
        this.cycleApVertical()
        break
      case 'apHeadingLeft':
        this.apNudgeHeading(-5)
        break
      case 'apHeadingRight':
        this.apNudgeHeading(5)
        break
    }
  }

  /* ------------------------------------------------------------------ */
  /* Frame loop                                                          */
  /* ------------------------------------------------------------------ */
  private frame = (now: number) => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.frame)
    const raw = (now - this.lastTime) / 1000
    this.lastTime = now
    const dtRaw = Math.max(0.0005, Math.min(MAX_FRAME_DT, raw))
    this.tick(dtRaw)
  }

  /** Interpolated display pose. Camera and model read this; physics never does. */
  private updateRenderPose(alpha: number) {
    const p = this.physics
    const dx = p.position.x - p.previousPosition.x
    const dy = p.position.y - p.previousPosition.y
    const dz = p.position.z - p.previousPosition.z
    // Do not smear across a deliberate reposition (reset, dev teleport).
    const jump = dx * dx + dy * dy + dz * dz
    this.renderAlpha = Math.max(0, Math.min(1, jump > 25 ? 1 : alpha))
    p.interpolatePose(this.renderAlpha, this.renderPos, this.renderQuat)
  }

  private tick(dtRaw: number) {
    const frameStart = performance.now()
    // Rolling frame-time window (last 180 frames) for average and 1% low FPS.
    const sampleMs = Math.min(1000, Math.max(0.1, dtRaw * 1000))
    this.frameSamples[this.frameSampleIdx] = sampleMs
    this.frameSampleIdx = (this.frameSampleIdx + 1) % this.frameSamples.length
    if (this.frameSampleCount < this.frameSamples.length) this.frameSampleCount++

    // FPS
    this.frames++
    this.fpsClock += dtRaw
    if (this.fpsClock >= 0.5) {
      this.fps = this.frames / this.fpsClock
      this.frames = 0
      this.fpsClock = 0
      const n = this.frameSampleCount
      let sum = 0
      for (let i = 0; i < n; i++) sum += this.frameSamples[i]
      this.frameMsAvg = sum / Math.max(1, n)
      this.fpsAvg = this.frameMsAvg > 0 ? 1000 / this.frameMsAvg : 0
      const worstCount = Math.max(1, Math.ceil(n * 0.01))
      const sorted = Array.from(this.frameSamples.subarray(0, n)).sort((a, b) => b - a)
      let worst = 0
      for (let i = 0; i < worstCount; i++) worst += sorted[i]
      const worstMs = worst / worstCount
      this.fpsLow1 = worstMs > 0 ? 1000 / worstMs : 0
      const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
      this.heapMb = mem ? mem.usedJSHeapSize / 1048576 : null
    }

    const paused = this.physicsPaused
    let stepped = 0

    if (!paused) {
      this.input.update(Math.min(dtRaw, 0.1))
      // Real elapsed time feeds the accumulator so simulation speed is independent
      // of frame rate. The old code clamped dt to 50 ms first, slowing flight at low FPS.
      this.accumulator += dtRaw
      while (this.accumulator >= FIXED_DT && stepped < MAX_STEPS) {
        // Wind is part of the fixed-step simulation, not the render loop.
        this.computeWind()
        this.stepPhysics(FIXED_DT)
        this.accumulator -= FIXED_DT
        this.flightElapsed += FIXED_DT
        stepped++
      }
      // Drop leftover backlog after a long hitch instead of spiralling.
      if (this.accumulator >= FIXED_DT) this.accumulator %= FIXED_DT
    }

    // Mouse look/orbit always responsive
    this.handleMouse(dtRaw)

    // Display-only interpolated pose between the last two fixed physics steps.
    this.updateRenderPose(paused ? 1 : this.accumulator / FIXED_DT)
    const snap = this.physics.snapshot(this.env)
    this.guidance = this.buildGuidance(snap)
    this.syncModel(dtRaw, snap)

    // Environment
    this.hour = this.config.hour + this.flightElapsed / 3600
    this.focusPos.copy(this.renderPos)
    this.updateCamera(dtRaw, paused, snap)
    this.world.update(
      paused ? dtRaw * 0.25 : dtRaw,
      this.camera.position,
      this.focusPos,
      this.hour,
      this.flightElapsed,
      this.windFromDeg,
      this.gustSpeed,
    )
    this.renderer.toneMappingExposure = this.world.state.exposure
    const night = this.world.state.isNight
    this.cockpitLight.intensity = night ? 0.55 : 0
    this.landingLight.intensity = night ? 9000 : 0

    // Audio
    if (this.audio.running) {
      const pct = this.physics.rpm / this.spec.maxRpm
      const ab = this.spec.hasAfterburner ? Math.max(0, (this.physics.throttle - 0.92) / 0.08) * (this.engineOn ? 1 : 0) : 0
      const gearWarning = !this.gearDown && !snap.onGround && snap.agl < 500 && snap.ias < 160
      this.audio.update(
        {
          rpmPct: pct,
          throttle: this.physics.throttle,
          airspeedKt: snap.ias,
          onGround: snap.onGround,
          engineOn: this.engineOn,
          stallWarning: snap.stallWarning,
          overspeed: snap.overspeed,
          afterburner: ab,
          gForce: snap.gForce,
          cockpit: this.cameraMode === 'cockpit',
          gearWarning,
        },
        dtRaw,
      )
    }

    // Task state
    if (!paused && this.runner) {
      const st = this.runner.getState()
      if (st.completed && !this.taskCompleteNotified) {
        this.taskCompleteNotified = true
        this.audio.playChime(st.passed !== false)
        if (st.passed) this.events.onToast(st.resultText ?? 'Objective complete', 'good')
        this.events.onTaskComplete(st)
        if (!this.physics.crashed) this.landingPaused = true
      }
      if (this.landingPaused && !this.physicsPaused) {
        this.landingPaused = false
        this.setPaused(true, 'debrief')
      }
    }

    // Telemetry
    this.telemetryTimer += dtRaw
    if (this.telemetryTimer >= 1 / 20) {
      this.telemetryTimer = 0
      this.pushTelemetry(snap)
    }

    // Adaptive resolution
    this.adaptClock += dtRaw
    if (this.adaptClock > 1.6) {
      this.adaptClock = 0
      const active = !paused && this.settings.adaptiveResolution
      let next = this.renderScale
      if (active) {
        if (this.fps < 40 && this.renderScale > 0.6) next = Math.max(0.6, this.renderScale - 0.1)
        else if (this.fps > 57 && this.renderScale < 1) next = Math.min(1, this.renderScale + 0.05)
      } else if (this.renderScale < 1) {
        next = 1
      }
      if (next !== this.renderScale) {
        this.renderScale = next
        this.renderer.setPixelRatio(this.baseDpr * this.renderScale)
        this.resize()
      }
    }

    // Render (optional GPU timer query when the driver supports it)
    const gl = this.gpuExt ? (this.renderer.getContext() as WebGL2RenderingContext) : null
    if (gl && this.gpuExt) {
      try {
        if (this.gpuPending) {
          const disjoint = gl.getParameter(this.gpuExt.GPU_DISJOINT_EXT)
          const available = gl.getQueryParameter(this.gpuPending, gl.QUERY_RESULT_AVAILABLE)
          if (disjoint) {
            gl.deleteQuery(this.gpuPending)
            this.gpuPending = null
          } else if (available) {
            const ns = gl.getQueryParameter(this.gpuPending, gl.QUERY_RESULT) as number
            this.gpuMs = ns / 1e6
            gl.deleteQuery(this.gpuPending)
            this.gpuPending = null
          }
        }
        if (!this.gpuPending && this.gpuExt) {
          const q = gl.createQuery()
          if (q) {
            gl.beginQuery(this.gpuExt.TIME_ELAPSED_EXT, q)
            this.gpuActive = q
          }
        }
      } catch {
        this.gpuExt = null
      }
    }
    this.cpuMs = this.cpuMs * 0.85 + (performance.now() - frameStart) * 0.15
    this.renderer.render(this.scene, this.camera)
    if (gl && this.gpuExt && this.gpuActive) {
      try {
        gl.endQuery(this.gpuExt.TIME_ELAPSED_EXT)
        this.gpuPending = this.gpuActive
        this.gpuActive = null
      } catch {
        this.gpuActive = null
      }
    }
  }

  private stepPhysics(dt: number) {
    const raw = this.input.getAxes()
    let pitch = raw.pitch
    let roll = raw.roll
    let yaw = raw.yaw
    if (this.autopilot.state.engaged) {
      const pre = this.physics.snapshot(this.env)
      if (pre.crashed || pre.onGround) {
        this.autopilot.disengage()
        this.events.onToast(`Autopilot disconnected${pre.crashed ? '' : ': weight on wheels'}`, 'warn')
      } else {
        const navHeading =
          this.autopilot.state.lateral === 'nav' && this.route && !this.routeComplete ? this.bearingToActiveWp() : null
        const out = this.autopilot.compute(pre, navHeading, dt)
        pitch = out.pitch
        roll = out.roll
        yaw = out.yaw
      }
    }
    this.apPitch = pitch
    this.apRoll = roll
    this.apYaw = yaw
    const inputs: ControlInputs = {
      pitch,
      roll,
      yaw,
      throttle: this.input.throttle,
      brake: this.input.brake,
      parkingBrake: this.brakeLatch,
      flaps: this.flapIndex / Math.max(1, this.spec.flapSteps),
      gear: this.gearDown ? 1 : 0,
      airbrake: this.airbrakeOn ? 1 : 0,
      engineOn: this.physics.crashed ? false : this.engineOn,
    }
    this.physics.update(dt, this.env, inputs)
    const vel = this.physics.velocity
    this.flownMeters += Math.hypot(vel.x, vel.z) * dt
    if (this.route && !this.routeComplete) this.updateRouteProgress()

    if (this.physics.consumeTakeoffEvent()) {
      this.takeoffCount++
      this.events.onEvent({ type: 'takeoff' })
      this.events.onToast('Positive rate, airborne', 'good')
    }

    if (this.runner) this.runner.update(this.physics.snapshot(this.env), dt)

    const landed = this.physics.consumeLanding()
    if (landed) {
      this.runner?.onLanding(landed)
      this.landingCount++
      this.bestLandingScore = Math.max(this.bestLandingScore, landed.score)
      this.audio.playClunk('touchdown', landed.sinkRate)
      this.events.onLanding(landed)
      if (landed.grade === 'A') this.events.onToast(`Butter! ${landed.score}/100 on runway ${landed.runway || 'unknown'}`, 'good')
      else if (landed.sinkRate > 3.2) this.events.onToast('Firm arrival. Inspect the airframe', 'warn')
      else this.events.onToast(`Touchdown ${landed.sinkRate.toFixed(2)} m/s · ${landed.score}/100`, landed.score >= 70 ? 'good' : 'info')
    }

    if (this.physics.crashed && !this.crashNotified) {
      this.crashNotified = true
      const reason = this.physics.crashReason || 'Aircraft destroyed'
      this.engineOn = false
      this.autopilot.disengage()
      this.audio.playClunk('crash')
      if (this.runner) this.runner.onCrash(reason)
      this.events.onEvent({ type: 'crash', reason })
      this.events.onToast(reason, 'warn')
    }
  }

  private computeWind() {
    const w = this.world.weather
    const t = this.flightElapsed
    const gustOsc = Math.sin(t * 0.83) * 0.55 + Math.sin(t * 1.93 + 1.3) * 0.3 + Math.sin(t * 0.31 + 0.4) * 0.35
    const gust = gustOsc * w.windGust * 0.5
    this.gustSpeed = Math.max(0.2, w.windSpeed + gust)
    const toRad = ((this.windFromDeg + 180) * Math.PI) / 180
    const vertical = Math.sin(t * 1.2 + 0.5) * w.turbulence * 0.8
    this.wind.set(Math.sin(toRad) * this.gustSpeed, vertical, -Math.cos(toRad) * this.gustSpeed)
    this.env.turbulence = w.turbulence
    this.env.time = t
  }

  private syncModel(dt: number, snapIn?: FlightSnapshot) {
    const snap = snapIn ?? this.physics.snapshot(this.env)
    const group = this.model.group
    group.position.copy(this.renderPos)
    group.quaternion.copy(this.renderQuat)

    const kind = this.spec.engineKind
    const pct = this.physics.rpm / this.spec.maxRpm
    const rate = kind === 'piston' ? (this.physics.rpm / 60) * Math.PI * 2 : 12 + pct * 68
    this.propAngle += rate * Math.min(0.1, dt)
    if (this.propAngle > Math.PI * 2 * 1000) this.propAngle -= Math.PI * 2 * 1000

    const ab = this.spec.hasAfterburner ? Math.max(0, (snap.throttle - 0.92) / 0.08) * (this.engineOn ? 1 : 0) : 0
    this.model.update(
      {
        aileron: this.autopilot.state.engaged ? this.apRoll : this.input.roll,
        elevator: this.autopilot.state.engaged ? this.apPitch : this.input.pitch,
        rudder: this.autopilot.state.engaged ? this.apYaw : this.input.yaw,
        flap: this.physics.flapPosition,
        gear: this.physics.gearPosition,
        propAngle: this.propAngle,
        throttle: snap.throttle,
        afterburner: ab,
        airbrakeVisual: this.spec.id === 'b737' ? Math.max(this.physics.airbrake, snap.onGround && snap.throttle < 0.1 && snap.ias > 30 ? 1 : 0) : this.physics.airbrake,
        brake: this.physics.brake,
        time: this.flightElapsed,
        ias: snap.ias,
        altitude: snap.altitude,
        heading: snap.heading,
        pitch: snap.pitch,
        roll: snap.roll,
        vs: snap.vs,
        gForce: snap.gForce,
      },
      dt,
    )
  }

  /* ------------------------------------------------------------------ */
  /* Camera                                                              */
  /* ------------------------------------------------------------------ */
  private handleMouse(dt: number) {
    if (this.physicsPaused) {
      this.input.consumeMouse()
      return
    }
    const m = this.input.consumeMouse()
    const mode = this.cameraMode
    if (mode === 'cockpit') {
      if (m.dx || m.dy) {
        this.headYaw = Math.max(-1.25, Math.min(1.25, this.headYaw - m.dx * 0.0034))
        this.headPitch = Math.max(-0.55, Math.min(0.55, this.headPitch - m.dy * 0.0028))
      }
      if (!this.input.dragging) {
        this.headYaw *= Math.exp(-dt * 1.2)
        this.headPitch *= Math.exp(-dt * 1.2)
      }
      if (m.doubleClick) {
        this.headYaw = 0
        this.headPitch = 0
      }
    } else if (mode === 'orbit' || mode === 'free') {
      if (m.dx || m.dy) {
        this.orbitYaw -= m.dx * 0.0055
        this.orbitPitch = Math.max(-0.06, Math.min(1.35, this.orbitPitch + m.dy * 0.0042))
        this.orbitLastInput = this.flightElapsed
      }
      if (m.wheel) {
        this.orbitZoom = Math.max(0.35, Math.min(3.6, this.orbitZoom * Math.pow(1.09, m.wheel)))
        this.orbitLastInput = this.flightElapsed
      }
      if (m.doubleClick) {
        this.orbitZoom = 1
        this.orbitPitch = 0.2
      }
    } else {
      // chase
      if (m.wheel) {
        this.wheelZoom = Math.max(0.65, Math.min(1.85, this.wheelZoom * Math.pow(1.07, m.wheel)))
      }
      if (m.doubleClick) this.wheelZoom = 1
    }
  }

  private speedShake(snap: FlightSnapshot): number {
    const cfg = GEAR_H.get(this.spec.id)!
    let amp = 0
    const stallAmt = snap.stallWarning || snap.stall ? 1 : 0
    amp += stallAmt * 0.014
    amp += this.world.weather.turbulence * Math.min(1, snap.ias / 160) * 0.016
    return amp / Math.max(1, cfg.dist / 15)
  }

  private updateCamera(dt: number, paused: boolean, snap: FlightSnapshot) {
    const cam = this.camera
    // Camera reads only the interpolated display pose.
    const q = this.renderQuat
    const p = this.renderPos
    const mode = this.cameraMode
    const D = this.dPos
    const DQ = this.dQuat
    const near = mode === 'cockpit' ? 0.035 : 0.2
    if (cam.near !== near) {
      cam.near = near
      cam.updateProjectionMatrix()
    }

    if (mode === 'cockpit') {
      if (cam.fov !== 66) {
        cam.fov = 66
        cam.updateProjectionMatrix()
      }
      this.model.group.updateMatrixWorld(true)
      this.model.cameraAnchor.getWorldPosition(D)
      this.tmpE.set(this.headPitch, this.headYaw, 0, 'YXZ')
      this.tmpQ.setFromEuler(this.tmpE)
      DQ.copy(q).multiply(this.tmpQ)
    } else if (mode === 'chase') {
      const cfg = GEAR_H.get(this.spec.id)!
      const fov = snap.ias > 200 ? 62 : 56
      if (cam.fov !== fov) {
        cam.fov = fov
        cam.updateProjectionMatrix()
      }
      const dist = cfg.dist * this.wheelZoom
      const height = cfg.height * this.wheelZoom
      this.tmpV.set(0, height, dist).applyQuaternion(q)
      D.copy(p).add(this.tmpV)
      if (paused || !this.chaseInit) {
        this.chasePos.copy(D)
        this.chaseInit = true
      } else {
        const k = 1 - Math.exp(-dt * cfg.stiff)
        this.chasePos.lerp(D, k)
      }
      D.copy(this.chasePos)
      this.tmpV.set(0, cfg.height * 0.22, -cfg.lookAhead).applyQuaternion(q)
      this.lookTarget.copy(p).add(this.tmpV)
      this.tmpV2.set(0, 1, 0).lerp(this.tmpV.set(0, 1, 0).applyQuaternion(q), 0.28).normalize()
      this.aimMat.lookAt(D, this.lookTarget, this.tmpV2)
      DQ.setFromRotationMatrix(this.aimMat)
    } else {
      const fov = mode === 'free' ? 48 : 52
      if (cam.fov !== fov) {
        cam.fov = fov
        cam.updateProjectionMatrix()
      }
      const radius = (ORBIT_R.get(this.spec.id) ?? 16) * this.orbitZoom * (mode === 'free' ? 1.7 : 1)
      if (mode === 'orbit' && !this.input.dragging && this.flightElapsed - this.orbitLastInput > 2.5) {
        this.orbitYaw += dt * 0.11
      }
      const cp = Math.cos(this.orbitPitch)
      const sp = Math.sin(this.orbitPitch)
      const lift = Math.max(1.4, radius * 0.05)
      D.set(p.x + Math.sin(this.orbitYaw) * cp * radius, p.y + sp * radius + lift, p.z + Math.cos(this.orbitYaw) * cp * radius)
      // never dip below local ground
      const gy = this.world.groundHeight(D.x, D.z) + 1.2
      if (D.y < gy) D.y = gy
      this.lookTarget.copy(p)
      this.lookTarget.y += Math.max(0.5, radius * 0.025)
      this.aimMat.lookAt(D, this.lookTarget, this.tmpV2.set(0, 1, 0))
      DQ.setFromRotationMatrix(this.aimMat)
    }

    // Ground-handling / aerodynamic buffet shake, smoothed so it never pops on.
    const targetShake = paused ? 0 : this.speedShake(snap) * (mode === 'cockpit' ? 0.14 : 1)
    this.shakeAmp += (targetShake - this.shakeAmp) * (1 - Math.exp(-dt * 6))
    if (this.shakeAmp > 0.0003) {
      this.shakeT += dt
      const s = this.shakeAmp
      const sx = (Math.sin(this.shakeT * 31.1) + Math.sin(this.shakeT * 47.7 + 2.1) * 0.5) * s
      const sy = (Math.sin(this.shakeT * 27.3 + 1.7) + Math.sin(this.shakeT * 53.9 + 0.4) * 0.5) * s
      this.tmpV.set(sx, sy, 0).applyQuaternion(DQ)
      D.add(this.tmpV)
    } else if (paused) {
      this.shakeAmp = 0
    }

    if (this.camBlend < 1) {
      this.camBlend = Math.min(1, this.camBlend + dt / 0.85)
      const e = this.camBlend * this.camBlend * (3 - 2 * this.camBlend)
      cam.position.lerpVectors(this.blendPos, D, e)
      cam.quaternion.slerpQuaternions(this.blendQuat, DQ, e)
    } else {
      cam.position.copy(D)
      cam.quaternion.copy(DQ)
    }
    cam.updateMatrixWorld()
  }

  /* ------------------------------------------------------------------ */
  /* Telemetry                                                           */
  /* ------------------------------------------------------------------ */
  private pushTelemetry(snapIn?: FlightSnapshot) {
    if (this.disposed) return
    const snap = snapIn ?? this.physics.snapshot(this.env)
    const info = this.renderer.info
    const waterRain = this.world.rainPositions ? this.world.rainPositions.length / 3 : 0
    this.events.onTelemetry({
      snap,
      cameraMode: this.cameraMode,
      paused: this.physicsPaused,
      pauseReason: this.pauseReason,
      fps: this.fps,
      perf: {
        fpsAvg: this.fpsAvg,
        fpsLow1: this.fpsLow1,
        frameMs: this.frameMsAvg,
        cpuMs: this.cpuMs,
        gpuMs: this.gpuMs,
        heapMb: this.heapMb,
        drawCalls: info.render.calls,
        triangles: info.render.triangles,
        points: info.render.points,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        programs: info.programs?.length ?? 0,
        chunks: this.world.terrainChunkCount,
        clouds: this.world.cloudCount,
        trees: this.world.placedTrees,
        rainDrops: waterRain,
      },
      taskId: this.runner?.task.id ?? null,
      taskState: this.runner ? this.runner.getState() : null,
      autopilot: { ...this.autopilot.state },
      navAvailable: !!(this.route && !this.routeComplete),
      guidance: this.guidance ? { ...this.guidance, waypoints: this.guidance.waypoints } : null,
      flightElapsed: this.flightElapsed,
      engineRunning: this.engineOn,
      gearTargetDown: this.gearDown,
      flapIndex: this.flapIndex,
      airbrakeOn: this.airbrakeOn,
      brakeOn: this.brakeLatch || this.input.brake,
      headingDeg: this.world.airportBuild.runway.heading,
      hour: this.hour,
      quality: this.config.quality,
      renderScale: this.renderScale,
    })
  }

  private resize = () => {
    if (this.disposed) return
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    if (w === 0 || h === 0) return
    this.renderer.setPixelRatio(this.baseDpr * this.renderScale)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
}
