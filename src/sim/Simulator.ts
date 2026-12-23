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
import type { WeatherId } from '../data/weather'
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
}

export type PauseReason = 'user' | 'debrief' | null

export interface SimTelemetry {
  snap: FlightSnapshot
  cameraMode: CameraMode
  paused: boolean
  pauseReason: PauseReason
  fps: number
  taskId: string | null
  taskState: TaskState | null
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

const FIXED_DT = 1 / 120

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

  // perf
  private renderScale = 1
  private baseDpr = 1
  private fps = 60
  private frames = 0
  private fpsClock = 0
  private adaptClock = 0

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

    this.audio = new AudioEngine(this.spec, this.world.weather, {
      master: settings.masterVolume,
      engine: settings.engineVolume,
      wind: settings.windVolume,
      warning: settings.warningVolume,
    })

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
    this.events.onToast(this.brakeLatch ? 'Parking brake: SET' : 'Brakes: RELEASED', 'info')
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
    this.flightElapsed = 0
    this.propAngle = 0
    this.accumulator = 0
    this.shakeT = 0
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
      this.physics.reset(new Vector3(px, py, pz), h, speed, true)
      const throttle = 0.62
      const flaps = air.flaps ?? 0
      this.physics.throttle = throttle
      this.physics.flapTarget = flaps
      this.physics.flapPosition = flaps
      this.physics.gearTarget = 1
      this.physics.gearPosition = 1
      this.physics.rpm = spec.idleRpm + throttle * (spec.maxRpm - spec.idleRpm)
      this.physics.onGround = false
      this.input.setThrottle(throttle)
      this.flapIndex = Math.round(flaps * spec.flapSteps)
      this.brakeLatch = false
    } else {
      const spawn = this.world.airportBuild.spawn
      this.physics.reset(new Vector3(spawn.x, spawn.y + spec.gearHeight, spawn.z), h, 0, true)
      this.input.setThrottle(0)
      // Physics handles wasOnGround = true on reset
    }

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
    this.audio.setSettings({
      master: settings.masterVolume,
      engine: settings.engineVolume,
      wind: settings.windVolume,
      warning: settings.warningVolume,
    })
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
    this.renderer.dispose()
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
    const dtRaw = Math.max(0.0005, Math.min(0.25, raw))
    const dt = Math.min(0.05, dtRaw)
    this.tick(dt, dtRaw)
  }

  private tick(dt: number, dtRaw: number) {
    // FPS
    this.frames++
    this.fpsClock += dtRaw
    if (this.fpsClock >= 0.5) {
      this.fps = this.frames / this.fpsClock
      this.frames = 0
      this.fpsClock = 0
    }

    const paused = this.physicsPaused

    if (!paused) {
      this.flightElapsed += dt
      this.input.update(dt)
      this.accumulator += dt
      let steps = 0
      while (this.accumulator >= FIXED_DT && steps < 10) {
        this.stepPhysics(FIXED_DT)
        this.accumulator -= FIXED_DT
        steps++
      }
      if (steps >= 10) this.accumulator = 0
    }

    // Mouse look/orbit always responsive
    this.handleMouse(dt)

    // Sync visual model
    const snap = this.physics.snapshot(this.env)
    this.syncModel(dt, snap)

    // Environment
    this.computeWind()
    this.hour = this.config.hour + this.flightElapsed / 3600
    this.focusPos.copy(this.physics.position)
    this.updateCamera(dt, paused)
    this.world.update(
      paused ? dt * 0.25 : dt,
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

    // Render
    this.renderer.render(this.scene, this.camera)
  }

  private stepPhysics(dt: number) {
    const axes = this.input.getAxes()
    const inputs: ControlInputs = {
      pitch: axes.pitch,
      roll: axes.roll,
      yaw: axes.yaw,
      throttle: this.input.throttle,
      brake: this.input.brake || this.brakeLatch,
      flaps: this.flapIndex / Math.max(1, this.spec.flapSteps),
      gear: this.gearDown ? 1 : 0,
      airbrake: this.airbrakeOn ? 1 : 0,
      engineOn: this.physics.crashed ? false : this.engineOn,
    }
    this.physics.update(dt, this.env, inputs)

    if (this.physics.consumeTakeoffEvent()) {
      this.takeoffCount++
      if (this.takeoffCount > 0) {
        this.events.onEvent({ type: 'takeoff' })
        this.events.onToast('Positive rate, airborne', 'good')
        void this.takeoffCount
      }
    }

    if (this.runner) this.runner.update(this.physics.snapshot(this.env), dt)

    const landed = this.physics.consumeLanding()
    if (landed) {
      this.runner?.onLanding(landed)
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
    group.position.copy(this.physics.position)
    group.quaternion.copy(this.physics.quaternion)

    const kind = this.spec.engineKind
    const pct = this.physics.rpm / this.spec.maxRpm
    const rate = kind === 'piston' ? (this.physics.rpm / 60) * Math.PI * 2 : 12 + pct * 68
    this.propAngle += rate * Math.min(0.05, dt)
    if (this.propAngle > Math.PI * 2 * 1000) this.propAngle -= Math.PI * 2 * 1000

    const ab = this.spec.hasAfterburner ? Math.max(0, (snap.throttle - 0.92) / 0.08) * (this.engineOn ? 1 : 0) : 0
    const axes = this.input.getAxes()
    this.model.update(
      {
        aileron: axes.roll,
        elevator: axes.pitch,
        rudder: axes.yaw,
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
    amp += stallAmt * (this.spec.id === 'c172' ? 0.03 : 0.02)
    amp += this.world.weather.turbulence * Math.min(1, snap.ias / 140) * 0.025
    amp += Math.min(1, snap.ias / 500) * 0.012
    const g = Math.abs(snap.gForce - 1)
    amp += Math.min(0.05, g * 0.02)
    return amp / (cfg.dist / 15)
  }

  private updateCamera(dt: number, paused: boolean) {
    const cam = this.camera
    const q = this.physics.quaternion
    const p = this.physics.position
    const mode = this.cameraMode
    const snap = this.physics.snapshot(this.env)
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

    // Shake
    const shake = paused ? 0 : this.speedShake(snap) * (mode === 'cockpit' ? 0.22 : 1)
    if (shake > 0.0001) {
      this.shakeT += dt
      const sx = Math.sin(this.shakeT * 43.1) * shake + Math.sin(this.shakeT * 71.7) * shake * 0.5
      const sy = Math.sin(this.shakeT * 37.3 + 1.7) * shake + Math.sin(this.shakeT * 63.9) * shake * 0.5
      this.tmpV.set(sx, sy, 0).applyQuaternion(DQ)
      D.add(this.tmpV)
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
    this.events.onTelemetry({
      snap,
      cameraMode: this.cameraMode,
      paused: this.physicsPaused,
      pauseReason: this.pauseReason,
      fps: this.fps,
      taskId: this.runner?.task.id ?? null,
      taskState: this.runner ? this.runner.getState() : null,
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
