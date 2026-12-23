import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react'
import { getAircraft, type AircraftSpec } from '../data/aircraft'
import { getAirport } from '../data/airports'
import { getWeather } from '../data/weather'
import { getTask, TASKS, type TaskState } from '../sim/tasks'
import type { LandingReport, FlightSnapshot } from '../sim/physics'
import { CAMERA_LABELS, Simulator, type SimConfig, type SimTelemetry, type SimUiEvent } from '../sim/Simulator'
import type { GameSettings } from '../settings'
import { QUALITY_PRESETS } from '../world/World'
import { AirspeedIndicator, Altimeter, AttitudeIndicator, EngineGauge, FuelMiniGauge, HeadingIndicator, TurnCoordinator, VerticalSpeed } from './Instruments'
import { MiniMap } from './MiniMap'
import { TouchControls } from './TouchControls'
import { ControlGuide } from './ControlGuide'
import { SettingsPanel } from './SettingsPanel'
import { formatHour } from './plan'
import {
  IconAlert,
  IconCamera,
  IconCheck,
  IconClose,
  IconEye,
  IconHelp,
  IconMonitor,
  IconPause,
  IconReset,
  IconStar,
  IconTrophy,
} from './Icons'

interface Props {
  config: SimConfig
  settings: GameSettings
  onSettingsChange: (patch: Partial<GameSettings>) => void
  onExit: () => void
  onNextTask: (taskId: string) => void
  onTaskComplete: (state: TaskState) => void
}

type ToastTone = 'info' | 'good' | 'warn'
interface Toast {
  id: number
  text: string
  tone: ToastTone
}
type PauseTab = 'home' | 'controls' | 'settings'

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

function GradeBadge({ grade, size = 'md' }: { grade: string; size?: 'sm' | 'md' | 'lg' }) {
  return <span className={`grade grade-${grade.toLowerCase()} grade-${size}`}>{grade}</span>
}

function Stars({ n, size = 22 }: { n: number; size?: number }) {
  return (
    <span className="debrief-stars" aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <IconStar key={i} size={size} filled={i < n} className={i < n ? 'star-on' : 'star-off'} />
      ))}
    </span>
  )
}

function landingVerdict(report: LandingReport): string {
  if (report.sinkRate < 0.45) return 'Butter. You could hardly feel the wheels touch.'
  if (report.sinkRate < 1.0) return 'Smooth arrival, with a nicely controlled sink rate.'
  if (report.sinkRate < 2.0) return 'Solid landing. Keep working the flare.'
  if (report.sinkRate < 3.2) return 'Firm arrival. Hold it off a little longer next time.'
  return 'Heavy touchdown. The airframe took a knock.'
}

/* ------------------------------------------------------------------ */
/* Systems panel (clickable throttle, gear, flaps, engine, brakes)     */
/* ------------------------------------------------------------------ */

function SystemsPanel({ sim, snap, spec, telemetry }: { sim: Simulator | null; snap: FlightSnapshot; spec: AircraftSpec; telemetry: SimTelemetry }) {
  const thrRef = useRef<HTMLDivElement | null>(null)
  const dragId = useRef<number | null>(null)

  const setFromY = (clientY: number) => {
    const el = thrRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const v = clamp(1 - (clientY - r.top - 7) / (r.height - 14), 0, 1)
    sim?.setThrottle(v)
  }
  const onThrDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragId.current = e.pointerId
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    setFromY(e.clientY)
  }
  const onThrMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragId.current !== e.pointerId) return
    setFromY(e.clientY)
  }
  const onThrUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragId.current === e.pointerId) dragId.current = null
  }
  const onThrWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    sim?.nudgeThrottle(e.deltaY < 0 ? 0.05 : -0.05)
  }

  const pct = Math.round(snap.throttle * 100)
  const gearText = snap.gear >= 0.97 ? 'Down' : snap.gear <= 0.03 ? 'Up' : 'Transit'
  const gearTone = gearText === 'Down' ? 'ok' : gearText === 'Up' ? 'idle' : 'warn'
  const flapIndex = snap.flapIndex

  return (
    <aside className="systems panel" aria-label="Aircraft systems">
      <div className="sys-throttle">
        <div className="sys-thr-head">
          <span className="sys-k">Throttle</span>
          <b>{pct}%</b>
        </div>
        <div
          ref={thrRef}
          className="thr-track"
          role="slider"
          aria-label="Throttle"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          tabIndex={-1}
          onPointerDown={onThrDown}
          onPointerMove={onThrMove}
          onPointerUp={onThrUp}
          onPointerCancel={onThrUp}
          onWheel={onThrWheel}
        >
          <div className="thr-fill" style={{ height: `${snap.throttle * 100}%` }} />
          {[25, 50, 75].map((m) => (
            <i key={m} className="thr-tick" style={{ bottom: `${m}%` }} />
          ))}
          <div className="thr-handle" style={{ bottom: `calc(${snap.throttle * 100}% - 7px)` }}>
            <i />
          </div>
        </div>
        <div className="thr-foot">
          <kbd>Shift</kbd>
          <span>+</span>
          <kbd>Ctrl</kbd>
          <span>−</span>
        </div>
      </div>

      <div className="sys-controls">
        <button type="button" className="sys-toggle" onClick={() => sim?.toggleEngine()}>
          <span className="sys-k">Engine</span>
          <span className={`sys-v ${telemetry.engineRunning ? 'ok' : 'bad'}`}>{telemetry.engineRunning ? 'Running' : 'Shut down'}</span>
          <kbd>I</kbd>
        </button>

        <button type="button" className="sys-toggle" onClick={() => sim?.toggleGear()}>
          <span className="sys-k">Landing gear</span>
          <span className={`sys-v ${gearTone}`}>{gearText}</span>
          <span className="gear-leds" aria-hidden="true">
            <i className={snap.gear >= 0.97 ? 'on' : snap.gear > 0.03 ? 'transit' : ''} />
            <i className={snap.gear >= 0.97 ? 'on' : snap.gear > 0.03 ? 'transit' : ''} />
            <i className={snap.gear >= 0.97 ? 'on' : snap.gear > 0.03 ? 'transit' : ''} />
          </span>
        </button>

        <div className="sys-stepper">
          <span className="sys-k">Flaps</span>
          <div className="stepper-btns">
            <button type="button" onClick={() => sim?.flapsUp()} disabled={flapIndex <= 0} aria-label="Flaps up">
              −
            </button>
            <b>
              {flapIndex}/{spec.flapSteps}
            </b>
            <button type="button" onClick={() => sim?.flapsDown()} disabled={flapIndex >= spec.flapSteps} aria-label="Flaps down">
              +
            </button>
          </div>
          <kbd>F</kbd>
        </div>

        {spec.hasAirbrake && (
          <button type="button" className={`sys-toggle ${telemetry.airbrakeOn ? 'is-on' : ''}`} onClick={() => sim?.toggleAirbrake()}>
            <span className="sys-k">Speedbrake</span>
            <span className={`sys-v ${telemetry.airbrakeOn ? 'warn' : 'idle'}`}>{telemetry.airbrakeOn ? 'Extended' : 'Stowed'}</span>
            <kbd>B</kbd>
          </button>
        )}

        <button type="button" className={`sys-toggle ${telemetry.brakeOn ? 'is-on' : ''}`} onClick={() => sim?.toggleBrake()}>
          <span className="sys-k">Wheel brake</span>
          <span className={`sys-v ${telemetry.brakeOn ? 'warn' : 'idle'}`}>{telemetry.brakeOn ? 'Set' : 'Off'}</span>
          <kbd>Space</kbd>
        </button>
      </div>
    </aside>
  )
}

/* ------------------------------------------------------------------ */
/* Landing debrief card (free flight)                                  */
/* ------------------------------------------------------------------ */

function LandingCard({ report, airportCode, onClose }: { report: LandingReport; airportCode: string; onClose: () => void }) {
  return (
    <div className="landing-card panel" role="status">
      <div className="landing-head">
        <GradeBadge grade={report.grade} />
        <div className="landing-score">
          <span className="eyebrow">Touchdown · {report.runway ? `Runway ${report.runway}` : 'Off runway'}</span>
          <strong>
            {report.score}
            <i>/100</i>
          </strong>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Dismiss landing report">
          <IconClose size={15} />
        </button>
      </div>
      <div className="landing-grid">
        <div>
          <span>Sink rate</span>
          <b>{report.sinkRate.toFixed(2)} m/s</b>
        </div>
        <div>
          <span>Speed</span>
          <b>{Math.round(report.speed)} kt</b>
        </div>
        <div>
          <span>Bank</span>
          <b>{report.bank.toFixed(1)}°</b>
        </div>
        <div>
          <span>Centreline</span>
          <b>{report.centerline.toFixed(1)} m</b>
        </div>
      </div>
      <p className="landing-note">{report.runway ? landingVerdict(report) : `${airportCode}: you landed off the paved runway.`}</p>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Task checklist                                                      */
/* ------------------------------------------------------------------ */

function TaskHud({ title, badge, state, onNextTask }: { title: string; badge: string; state: TaskState; onNextTask?: () => void }) {
  const done = state.steps.filter((s) => s.done).length
  return (
    <div className={`task-hud panel ${state.completed ? 'is-complete' : ''}`}>
      <div className="task-hud-head">
        <span className="task-badge">{badge}</span>
        <strong>{title}</strong>
        <span className="task-count">
          {done}/{state.steps.length}
        </span>
        {onNextTask && state.completed && (
          <button type="button" className="task-next" onClick={onNextTask}>
            Next
          </button>
        )}
      </div>
      <ul className="task-steps">
        {state.steps.map((s, i) => (
          <li key={s.label} className={s.done ? 'done' : s.active ? 'active' : ''}>
            <span className="step-dot">{s.done ? <IconCheck size={11} /> : i + 1}</span>
            <span>{s.label}</span>
          </li>
        ))}
      </ul>
      {state.waypoint && (
        <div className="task-hud-wp">
          <span className="wp-dot" /> Guidance · {state.waypoint.label}
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Main simulator screen                                               */
/* ------------------------------------------------------------------ */

export function SimulatorScreen({ config, settings, onSettingsChange, onExit, onNextTask, onTaskComplete }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const simRef = useRef<Simulator | null>(null)
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const onSettingsRef = useRef(onSettingsChange)
  onSettingsRef.current = onSettingsChange
  const onTaskCompleteRef = useRef(onTaskComplete)
  onTaskCompleteRef.current = onTaskComplete

  const [telemetry, setTelemetry] = useState<SimTelemetry | null>(null)
  const [showPerf, setShowPerf] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [landingReport, setLandingReport] = useState<LandingReport | null>(null)
  const [pauseTab, setPauseTab] = useState<PauseTab>('home')
  const [error, setError] = useState<string | null>(null)
  const [crashReason, setCrashReason] = useState<string | null>(null)
  const [coarse] = useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches && (navigator.maxTouchPoints ?? 0) > 0,
  )
  const [viewport, setViewport] = useState(() => ({
    w: typeof window === 'undefined' ? 1440 : window.innerWidth,
    h: typeof window === 'undefined' ? 900 : window.innerHeight,
  }))
  const compact = coarse || viewport.w <= 820 || viewport.h <= 520

  const toastId = useRef(0)
  const toastTimers = useRef<number[]>([])

  const spec = getAircraft(config.aircraftId)
  const airport = getAirport(config.airportId)
  const weather = getWeather(config.weatherId)
  const task = getTask(config.taskId ?? undefined)

  const pushToast = useCallback((text: string, tone: ToastTone = 'info') => {
    const id = ++toastId.current
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }])
    const timer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
      toastTimers.current = toastTimers.current.filter((t) => t !== timer)
    }, 3600)
    toastTimers.current.push(timer)
  }, [])

  const handleSimEvent = useCallback(
    (e: SimUiEvent) => {
      switch (e.type) {
        case 'help':
          setPauseTab('controls')
          simRef.current?.setPaused(true, 'user')
          break
        case 'hud': {
          const next = !settingsRef.current.showHud
          onSettingsRef.current({ showHud: next })
          pushToast(next ? 'HUD strip shown' : 'HUD strip hidden', 'info')
          break
        }
        case 'paused':
          if (!e.paused) setPauseTab('home')
          break
        case 'takeoff':
          setCrashReason(null)
          setLandingReport(null)
          break
        case 'crash':
          setCrashReason(e.reason)
          setLandingReport(null)
          break
        case 'reset':
          setCrashReason(null)
          setLandingReport(null)
          break
        default:
          break
      }
    },
    [pushToast],
  )

  /* ------------------------------ Lifecycle ------------------------------ */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    document.body.classList.add('sim-active')
    let sim: Simulator | null = null
    try {
      sim = new Simulator(canvas, config, settingsRef.current, {
        onTelemetry: (t) => setTelemetry(t),
        onToast: (text, tone) => pushToast(text, tone ?? 'info'),
        onEvent: (e) => handleSimEvent(e),
        onLanding: (r) => setLandingReport(r),
        onTaskComplete: (st) => onTaskCompleteRef.current(st),
      })
      simRef.current = sim
    } catch (err) {
      console.error('Failed to start simulator', err)
      setError(err instanceof Error ? err.message : 'WebGL could not be initialised on this device.')
    }
    return () => {
      simRef.current = null
      sim?.dispose()
      document.body.classList.remove('sim-active')
    }
  }, [config, pushToast, handleSimEvent])

  useEffect(() => {
    simRef.current?.setSettings(settings)
  }, [settings])

  useEffect(() => {
    const timers = toastTimers.current
    return () => {
      timers.forEach((t) => window.clearTimeout(t))
    }
  }, [])

  // Pause when the tab is hidden or the window loses focus.
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
  }, [])

  useEffect(() => {
    const pauseNow = () => {
      const sim = simRef.current
      if (sim && !sim.physicsPaused) sim.setPaused(true, 'user')
    }
    const onVis = () => {
      if (document.hidden) pauseNow()
    }
    window.addEventListener('blur', pauseNow)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('blur', pauseNow)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])

  const snap = telemetry?.snap ?? null
  const taskState = telemetry?.taskState ?? null
  const paused = telemetry?.paused ?? false
  const pauseReason = telemetry?.pauseReason ?? null
  const cameraMode = telemetry?.cameraMode ?? 'chase'
  const showHud = settings.showHud

  const debriefActive = !!taskState && taskState.completed && paused && pauseReason === 'debrief'
  const debriefPending = !!taskState && taskState.completed && !debriefActive && !snap?.crashed && pauseReason !== 'user'
  const pauseMenuActive = paused && pauseReason === 'user' && !error
  const crashed = !!snap?.crashed && !!crashReason && !debriefActive

  const nextTraining =
    task && task.mode === 'training' ? TASKS.filter((x) => x.mode === 'training').find((_, i, arr) => arr[i - 1]?.id === task.id) ?? null : null

  /* ------------------------------ Warnings ------------------------------ */
  const warnings: { text: string; tone: 'red' | 'amber'; blink?: boolean }[] = []
  if (snap) {
    if (snap.stall) warnings.push({ text: 'Stall', tone: 'red', blink: true })
    else if (snap.stallWarning) warnings.push({ text: 'Stall warning', tone: 'amber' })
    if (snap.overspeed) warnings.push({ text: 'Overspeed', tone: 'red' })
    if (!snap.onGround && snap.agl < 420 && snap.vs < -80 && snap.gear < 0.2) warnings.push({ text: 'Check gear', tone: 'amber' })
    if (!snap.onGround && snap.agl < 90 && snap.vs < -1300) warnings.push({ text: 'Pull up', tone: 'red', blink: true })
    if (snap.fuelPct < 12) warnings.push({ text: 'Low fuel', tone: 'amber' })
    if (snap.damage > 0.35) warnings.push({ text: 'Airframe damage', tone: 'amber' })
  }

  /* -------------------------------- Error -------------------------------- */
  if (error) {
    return (
      <div className="sim-root sim-error-root">
        <div className="sim-error panel">
          <span className="eyebrow">3D view unavailable</span>
          <h1>We could not start the simulator.</h1>
          <p>
            SkyForge needs WebGL 2 for its real-time 3D world. Your browser or graphics driver may have it disabled, or another
            tab may be using all available graphics memory.
          </p>
          <code>{error}</code>
          <div className="sim-error-actions">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Reload and try again
            </button>
            <button type="button" className="btn btn-ghost" onClick={onExit}>
              Back to flight planner
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="sim-root" onPointerUp={(e) => {
      const btn = (e.target as HTMLElement).closest('button')
      if (btn) window.setTimeout(() => btn.blur(), 0)
    }}>
      <canvas ref={canvasRef} className="sim-canvas" aria-label="3D flight simulator view" />

      {snap && telemetry && (
        <div className={`sim-ui ${compact ? 'is-compact' : ''}`}>
          {/* ----------------------------- Top-left ----------------------------- */}
          <div className="sim-status panel">
            <div className="status-main">
              <strong>{spec.shortName}</strong>
              <span className="status-reg">{spec.registration}</span>
            </div>
            <div className="status-route">
              {airport.icao} · Runway {airport.runways[0].designator[0]} · {weather.name} · {formatHour(telemetry.hour)}
            </div>
            <div className="status-meta">
              <span>
                <IconCamera size={12} /> {CAMERA_LABELS[cameraMode]}
              </span>
              <span>{Math.round(telemetry.fps)} FPS</span>
              <span>{Math.round(telemetry.renderScale * 100)}% res</span>
              <button
                type="button"
                className={`perf-toggle ${showPerf ? 'is-on' : ''}`}
                onClick={() => setShowPerf((v) => !v)}
                aria-expanded={showPerf}
                title="Performance monitor"
              >
                Perf
              </button>
            </div>
          </div>

          {showPerf && (
            <div className="perf-panel panel" role="status" aria-label="Performance monitor">
              <div className="perf-head">
                <span>Performance monitor</span>
                <small>
                  {QUALITY_PRESETS[telemetry.quality].label} · {Math.round(telemetry.renderScale * 100)}% res
                </small>
              </div>
              <dl className="perf-grid">
                <div><dt>Avg FPS</dt><dd>{telemetry.perf.fpsAvg.toFixed(1)}</dd></div>
                <div><dt>1% low</dt><dd>{telemetry.perf.fpsLow1.toFixed(1)}</dd></div>
                <div><dt>Frame time</dt><dd>{telemetry.perf.frameMs.toFixed(1)} ms</dd></div>
                <div><dt>CPU update</dt><dd>{telemetry.perf.cpuMs.toFixed(2)} ms</dd></div>
                <div><dt>GPU time</dt><dd>{telemetry.perf.gpuMs != null ? `${telemetry.perf.gpuMs.toFixed(2)} ms` : 'n/a'}</dd></div>
                <div><dt>JS heap</dt><dd>{telemetry.perf.heapMb != null ? `${telemetry.perf.heapMb.toFixed(0)} MB` : 'n/a'}</dd></div>
                <div><dt>Draw calls</dt><dd>{telemetry.perf.drawCalls}</dd></div>
                <div><dt>Triangles</dt><dd>{telemetry.perf.triangles.toLocaleString('en-US')}</dd></div>
                <div><dt>Geometries</dt><dd>{telemetry.perf.geometries}</dd></div>
                <div><dt>Textures</dt><dd>{telemetry.perf.textures}</dd></div>
                <div><dt>Shaders</dt><dd>{telemetry.perf.programs}</dd></div>
                <div><dt>Terrain meshes</dt><dd>{telemetry.perf.chunks}</dd></div>
                <div><dt>Clouds</dt><dd>{telemetry.perf.clouds}</dd></div>
                <div><dt>Trees</dt><dd>{telemetry.perf.trees}</dd></div>
                <div><dt>Rain drops</dt><dd>{telemetry.perf.rainDrops}</dd></div>
              </dl>
              <p className="perf-note">
                Frame statistics are measured live in this browser. GPU time is shown only when the driver exposes EXT_disjoint_timer_query.
              </p>
            </div>
          )}

          {/* ----------------------------- Top-right ----------------------------- */}
          <div className="sim-quickbar">
            <button type="button" className="qbtn" onClick={() => simRef.current?.cycleCamera()} title="Cycle camera (C)">
              <IconCamera size={17} />
              <span className="qbtn-lbl">{CAMERA_LABELS[cameraMode]}</span>
              <kbd>C</kbd>
            </button>
            <button type="button" className={`qbtn ${showHud ? 'is-on' : ''}`} onClick={() => handleSimEvent({ type: 'hud' })} title="Toggle HUD strip (H)">
              <IconEye size={17} />
              <span className="qbtn-lbl">HUD</span>
              <kbd>H</kbd>
            </button>
            <button type="button" className="qbtn" onClick={() => handleSimEvent({ type: 'help' })} title="Controls guide (/)">
              <IconHelp size={17} />
              <span className="qbtn-lbl">Controls</span>
              <kbd>/</kbd>
            </button>
            <button
              type="button"
              className={`qbtn ${showPerf ? 'is-on' : ''}`}
              onClick={() => setShowPerf((v) => !v)}
              title="Performance monitor"
              aria-expanded={showPerf}
            >
              <IconMonitor size={17} />
              <span className="qbtn-lbl">Perf</span>
            </button>
            <button type="button" className="qbtn qbtn-pause" onClick={() => simRef.current?.setPaused(true, 'user')} title="Pause (P)">
              <IconPause size={17} />
              <span className="qbtn-lbl">Pause</span>
              <kbd>P</kbd>
            </button>
          </div>

          {/* ----------------------------- Top-centre ----------------------------- */}
          <div className="sim-top-center">
            {showHud && (
              <div className="hud-strip panel" role="status" aria-label="Flight data">
                <div>
                  <span>IAS</span>
                  <b>{Math.round(snap.ias)}</b>
                  <i>kt</i>
                </div>
                <div>
                  <span>ALT</span>
                  <b>{Math.round(snap.altitude).toLocaleString('en-US')}</b>
                  <i>ft</i>
                </div>
                <div>
                  <span>VS</span>
                  <b className={snap.vs >= 0 ? 'up' : 'down'}>
                    {snap.vs >= 0 ? '+' : '−'}
                    {Math.abs(Math.round(snap.vs))}
                  </b>
                  <i>fpm</i>
                </div>
                <div>
                  <span>HDG</span>
                  <b>{Math.round(snap.heading).toString().padStart(3, '0')}°</b>
                </div>
                <div>
                  <span>G</span>
                  <b>{snap.gForce.toFixed(1)}</b>
                </div>
                <div>
                  <span>AOA</span>
                  <b>{snap.alpha.toFixed(0)}°</b>
                </div>
              </div>
            )}

            {warnings.length > 0 && (
              <div className="warn-stack" role="alert" aria-live="assertive">
                {warnings.map((w) => (
                  <span key={w.text} className={`warn-pill warn-${w.tone} ${w.blink ? 'blink' : ''}`}>
                    <IconAlert size={14} /> {w.text}
                  </span>
                ))}
              </div>
            )}

            {task && taskState && !debriefActive && !crashed && (
              <TaskHud
                title={task.title}
                badge={task.badge}
                state={taskState}
                onNextTask={nextTraining ? () => onNextTask(nextTraining.id) : undefined}
              />
            )}

            <div className="sim-toasts" aria-live="polite">
              {toasts.map((t) => (
                <div key={t.id} className={`toast toast-${t.tone}`}>
                  {t.tone === 'good' && <IconCheck size={14} />}
                  {t.tone === 'warn' && <IconAlert size={14} />}
                  <span>{t.text}</span>
                </div>
              ))}
            </div>
          </div>

          {/* ----------------------------- Left systems ----------------------------- */}
          {!compact && <SystemsPanel sim={simRef.current} snap={snap} spec={spec} telemetry={telemetry} />}

          {/* ----------------------------- Right column ----------------------------- */}
          <div className="sim-right">
            {!crashReason && <MiniMap snap={snap} airport={airport} taskState={taskState} />}
            {landingReport && !taskState && !crashed && !debriefActive && (
              <LandingCard report={landingReport} airportCode={airport.icao} onClose={() => setLandingReport(null)} />
            )}
          </div>

          {/* ----------------------------- Instrument dock ----------------------------- */}
          <div className="sim-dock panel" role="group" aria-label="Cockpit instruments">
            <div className="dock-group dock-main">
              <div className="instrument">
                <AirspeedIndicator value={snap.ias} spec={spec} />
              </div>
              <div className="instrument">
                <AttitudeIndicator pitch={snap.pitch} roll={snap.roll} slip={snap.slip} />
              </div>
              <div className="instrument">
                <Altimeter altitude={snap.altitude} />
              </div>
              <div className="instrument instrument-optional">
                <TurnCoordinator roll={snap.roll} slip={snap.slip} />
              </div>
              <div className="instrument">
                <HeadingIndicator heading={snap.heading} />
              </div>
              <div className="instrument instrument-optional">
                <VerticalSpeed vs={snap.vs} />
              </div>
            </div>
            <div className="dock-sep" aria-hidden="true" />
            <div className="dock-group dock-aux">
              <div className="instrument instrument-engine">
                <EngineGauge rpm={snap.rpm} rpmPct={snap.rpmPct} spec={spec} />
              </div>
              <div className="instrument-fuel">
                <FuelMiniGauge pct={snap.fuelPct} fuel={snap.fuel} capacity={spec.fuelCapacity} />
              </div>
            </div>
          </div>

          {/* ----------------------------- Touch controls ----------------------------- */}
          {compact && !paused && !crashed && (
            <TouchControls
              sim={simRef.current}
              throttle={snap.throttle}
              gearDown={snap.gear >= 0.97}
              gearTransit={snap.gear > 0.03 && snap.gear < 0.97}
              flapIndex={snap.flapIndex}
              flapSteps={spec.flapSteps}
              hasAirbrake={spec.hasAirbrake}
              airbrakeOn={telemetry.airbrakeOn}
              brakeOn={telemetry.brakeOn}
            />
          )}

          {/* ----------------------------- Debrief overlay ----------------------------- */}
          {debriefActive && task && taskState && (
            <div className="modal-backdrop debrief-backdrop">
              <div className="modal-card debrief-card" role="dialog" aria-modal="true" aria-label="Flight debrief">
                <div className="debrief-top">
                  <div>
                    <span className="eyebrow">Flight debrief · {task.mode}</span>
                    <h2>{task.title}</h2>
                    {taskState.resultText && (
                      <p className={`debrief-result ${taskState.passed ? 'is-pass' : 'is-fail'}`}>
                        {taskState.passed ? <IconTrophy size={17} /> : <IconAlert size={17} />}
                        {taskState.resultText}
                      </p>
                    )}
                  </div>
                  <Stars n={taskState.stars} size={26} />
                </div>

                {taskState.landing && (
                  <div className="debrief-landing">
                    <div className="debrief-grade">
                      <GradeBadge grade={taskState.landing.grade} size="lg" />
                      <div>
                        <strong>
                          {taskState.landing.score}
                          <i>/100</i>
                        </strong>
                        <span>Landing score</span>
                      </div>
                    </div>
                    <div className="debrief-stats">
                      <div>
                        <span>Runway</span>
                        <b>{taskState.landing.runway || 'Off runway'}</b>
                      </div>
                      <div>
                        <span>Sink rate</span>
                        <b>{taskState.landing.sinkRate.toFixed(2)} m/s</b>
                      </div>
                      <div>
                        <span>Touchdown</span>
                        <b>{Math.round(taskState.landing.speed)} kt</b>
                      </div>
                      <div>
                        <span>Bank</span>
                        <b>{taskState.landing.bank.toFixed(1)}°</b>
                      </div>
                      <div>
                        <span>Centreline</span>
                        <b>{taskState.landing.centerline.toFixed(1)} m</b>
                      </div>
                      <div>
                        <span>Target</span>
                        <b>{task.targetScore ? `${task.targetScore}/100` : 'Any runway'}</b>
                      </div>
                    </div>
                  </div>
                )}

                <div className="debrief-steps">
                  {taskState.steps.map((s) => (
                    <div key={s.label} className={`debrief-step ${s.done ? 'done' : ''}`}>
                      <span className="step-dot">{s.done ? <IconCheck size={11} /> : '·'}</span>
                      {s.label}
                    </div>
                  ))}
                </div>

                <div className="debrief-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      simRef.current?.resetFlight()
                    }}
                  >
                    <IconReset size={16} /> Fly again
                  </button>
                  {taskState.passed !== false && (
                    <button type="button" className="btn btn-outline" onClick={() => simRef.current?.resumeFromDebrief()}>
                      Continue flying
                    </button>
                  )}
                  {nextTraining && task.mode === 'training' && (
                    <button type="button" className="btn btn-outline" onClick={() => onNextTask(nextTraining.id)}>
                      Next lesson: {nextTraining.title}
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost" onClick={onExit}>
                    Back to planner
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ----------------------------- Crash overlay ----------------------------- */}
          {crashed && (
            <div className="modal-backdrop">
              <div className="modal-card crash-card" role="alertdialog" aria-modal="true" aria-label="Aircraft destroyed">
                <div className="crash-icon">
                  <IconAlert size={28} />
                </div>
                <span className="eyebrow">Flight terminated</span>
                <h2>Airframe lost</h2>
                <p className="crash-reason">{crashReason}</p>
                <p className="crash-sub">
                  {spec.shortName} · {airport.icao} Runway {airport.runways[0].designator[0]}
                </p>
                <div className="debrief-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setCrashReason(null)
                      simRef.current?.resetFlight()
                    }}
                  >
                    <IconReset size={16} /> Reposition on runway
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={onExit}>
                    Back to planner
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ----------------------------- Pause menu ----------------------------- */}
          {pauseMenuActive && (
            <div className="modal-backdrop pause-backdrop">
              <div className="modal-card pause-card" role="dialog" aria-modal="true" aria-label="Paused">
                <div className="pause-head">
                  <div>
                    <span className="eyebrow">Flight paused</span>
                    <h2>Take a breath.</h2>
                  </div>
                  <button type="button" className="icon-btn" onClick={() => simRef.current?.setPaused(false)} aria-label="Resume flight">
                    <IconClose size={18} />
                  </button>
                </div>

                <div className="pause-body">
                  <nav className="pause-nav" aria-label="Pause menu">
                    <button type="button" className="btn btn-primary pause-resume" onClick={() => simRef.current?.setPaused(false)}>
                      Resume flight
                    </button>
                    <button
                      type="button"
                      className={`pause-link ${pauseTab === 'home' ? 'is-active' : ''}`}
                      onClick={() => setPauseTab('home')}
                    >
                      Flight overview
                    </button>
                    <button
                      type="button"
                      className={`pause-link ${pauseTab === 'controls' ? 'is-active' : ''}`}
                      onClick={() => setPauseTab('controls')}
                    >
                      Controls guide
                    </button>
                    <button
                      type="button"
                      className={`pause-link ${pauseTab === 'settings' ? 'is-active' : ''}`}
                      onClick={() => setPauseTab('settings')}
                    >
                      Settings
                    </button>
                    <div className="pause-nav-sep" />
                    <button
                      type="button"
                      className="pause-link"
                      onClick={() => {
                        simRef.current?.resetFlight()
                      }}
                    >
                      Restart flight
                    </button>
                    <button type="button" className="pause-link pause-exit" onClick={onExit}>
                      Exit to planner
                    </button>
                  </nav>

                  <div className="pause-content">
                    {pauseTab === 'home' && (
                      <div className="pause-overview">
                        <span className="eyebrow">Flight overview</span>
                        <h3>
                          {spec.shortName} · {airport.icao}
                        </h3>
                        <p className="pause-sub">
                          Runway {airport.runways[0].designator[0]} · {weather.name} · {formatHour(telemetry.hour)} local ·{' '}
                          {QUALITY_PRESETS[telemetry.quality].label} graphics
                        </p>
                        <div className="pause-stats">
                          <div>
                            <span>Airspeed</span>
                            <b>{Math.round(snap.ias)} kt</b>
                          </div>
                          <div>
                            <span>Altitude</span>
                            <b>{Math.round(snap.altitude).toLocaleString('en-US')} ft</b>
                          </div>
                          <div>
                            <span>Heading</span>
                            <b>{Math.round(snap.heading).toString().padStart(3, '0')}°</b>
                          </div>
                          <div>
                            <span>Throttle</span>
                            <b>{Math.round(snap.throttle * 100)}%</b>
                          </div>
                          <div>
                            <span>Fuel</span>
                            <b>{snap.fuelPct.toFixed(0)}%</b>
                          </div>
                          <div>
                            <span>Camera</span>
                            <b>{CAMERA_LABELS[cameraMode]}</b>
                          </div>
                        </div>
                        {task && (
                          <div className="pause-task">
                            <span className="eyebrow">{task.mode} · {task.badge}</span>
                            <strong>{task.title}</strong>
                            <ul>
                              {(task.brief.length ? task.brief : task.steps ?? []).slice(0, 4).map((b) => (
                                <li key={b}>{b}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <p className="pause-tip">
                          <kbd>P</kbd> or <kbd>Esc</kbd> resumes instantly. Drag the 3D view to look around or orbit; scroll to zoom.
                        </p>
                      </div>
                    )}
                    {pauseTab === 'controls' && <ControlGuide />}
                    {pauseTab === 'settings' && <SettingsPanel settings={settings} onChange={onSettingsChange} inSim />}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Debrief is about to open (paused one frame later) — keep the HUD quiet */}
          {debriefPending && <div className="debrief-pending" aria-hidden="true" />}
        </div>
      )}
    </div>
  )
}
