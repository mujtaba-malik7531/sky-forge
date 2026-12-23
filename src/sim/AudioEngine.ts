import type { AircraftSpec } from '../data/aircraft'
import type { WeatherPreset } from '../data/weather'

export interface AudioFrame {
  rpmPct: number
  throttle: number
  airspeedKt: number
  onGround: boolean
  engineOn: boolean
  stallWarning: boolean
  overspeed: boolean
  afterburner: number
  gForce: number
  /** True while the camera is inside the cockpit: interior mix, less wind. */
  cockpit?: boolean
  /** Landing gear is up while low and slow. */
  gearWarning?: boolean
}

export interface AudioSettings {
  master: number
  engine: number
  environment: number
  cockpit: number
  effects: number
  warning: number
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/**
 * Fully synthesised soundscape built on the Web Audio API (no audio assets).
 *
 * Buses: engine / environment (wind + rain) / cockpit ambience / effects
 * (gear, flaps, touchdown, UI) / warnings + chimes -> master -> limiter -> out.
 *
 * Engine layers are built once for the aircraft's engine type and controlled
 * with AudioParam smoothing only, so there are no clicks or graph surgery while
 * flying. Piston engines use a low-passed firing pulse + exhaust burble + prop
 * wash rather than raw saw/square buzz; jets use fan rumble, low-passed core
 * buzz, hiss, spool whine and (for the F-16) an afterburner layer.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null
  private started = false
  private spec: AircraftSpec
  private weather: WeatherPreset
  private settings: AudioSettings

  private master!: GainNode
  private engineBus!: GainNode
  private envBus!: GainNode
  private cockpitBus!: GainNode
  private fxBus!: GainNode
  private warnBus!: GainNode

  private pinkBuffer!: AudioBuffer
  private whiteBuffer!: AudioBuffer

  // piston layers
  private pOut!: GainNode
  private pMix!: GainNode
  private pLow!: BiquadFilterNode
  private pAM!: GainNode
  private pOscFire!: OscillatorNode
  private pOscRot!: OscillatorNode
  private pBand!: BiquadFilterNode
  private pNoiseGain!: GainNode
  private pLfo!: OscillatorNode
  private pLfoGain!: GainNode
  private pHissBand!: BiquadFilterNode
  private pHissGain!: GainNode

  // jet layers
  private jOut!: GainNode
  private jCore!: OscillatorNode
  private jCoreLow!: BiquadFilterNode
  private jCoreGain!: GainNode
  private jCoreAM!: GainNode
  private jLfo!: OscillatorNode
  private jLfoGain!: GainNode
  private jRumbleLow!: BiquadFilterNode
  private jRumbleGain!: GainNode
  private jHissBand!: BiquadFilterNode
  private jHissGain!: GainNode
  private jWhine1!: OscillatorNode
  private jWhine2!: OscillatorNode
  private jWhine1Gain!: GainNode
  private jWhine2Gain!: GainNode
  private jSub!: OscillatorNode
  private jSubGain!: GainNode
  private jAbLow!: BiquadFilterNode
  private jAbGain!: GainNode

  // environment
  private windBand!: BiquadFilterNode
  private windGain!: GainNode
  private windHiGain!: GainNode
  private rainGain!: GainNode

  // cockpit ambience
  private cockpitFactor = 0.06
  private ambNoiseGain!: GainNode

  // warnings
  private stallEnv!: GainNode
  private overEnv!: GainNode
  private gearEnv!: GainNode

  // state
  private engineLevel = 0
  private prevEngineOn: boolean | null = null
  private paused = false

  constructor(spec: AircraftSpec, weather: WeatherPreset, settings: AudioSettings) {
    this.spec = spec
    this.weather = weather
    this.settings = settings
  }

  get running() {
    return this.started && this.ctx !== null
  }

  setSettings(settings: AudioSettings) {
    this.settings = settings
    if (!this.ctx || !this.started) return
    const t = this.ctx.currentTime
    const set = (node: GainNode, value: number) => {
      if (!node) return
      node.gain.setTargetAtTime(this.paused && node === this.master ? 0 : value, t, 0.08)
    }
    set(this.master, settings.master)
    set(this.engineBus, settings.engine)
    set(this.envBus, settings.environment)
    set(this.fxBus, settings.effects)
    set(this.warnBus, settings.warning)
    set(this.cockpitBus, settings.cockpit * this.cockpitFactor)
  }

  setPaused(paused: boolean) {
    this.paused = paused
    if (!this.ctx || !this.master) return
    this.master.gain.setTargetAtTime(paused ? 0 : this.settings.master, this.ctx.currentTime, 0.1)
  }

  /** Must be called from (or after) a user gesture; safe to call repeatedly. */
  async start() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') await this.ctx.resume().catch(() => undefined)
      return
    }
    type WindowWithWebkit = Window & { webkitAudioContext?: typeof AudioContext }
    const Ctor = window.AudioContext ?? (window as WindowWithWebkit).webkitAudioContext
    if (!Ctor) return
    try {
      this.ctx = new Ctor()
    } catch {
      return
    }
    const ctx = this.ctx
    this.started = true

    /* ------------------------- Noise buffers ------------------------- */
    const pinkLen = Math.floor(ctx.sampleRate * 3)
    this.pinkBuffer = ctx.createBuffer(1, pinkLen, ctx.sampleRate)
    {
      const data = this.pinkBuffer.getChannelData(0)
      let b0 = 0
      let b1 = 0
      let b2 = 0
      for (let i = 0; i < pinkLen; i++) {
        const white = Math.random() * 2 - 1
        b0 = 0.99765 * b0 + white * 0.099046
        b1 = 0.963 * b1 + white * 0.2965164
        b2 = 0.57 * b2 + white * 1.0526913
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.22
      }
    }
    const whiteLen = Math.floor(ctx.sampleRate * 2)
    this.whiteBuffer = ctx.createBuffer(1, whiteLen, ctx.sampleRate)
    {
      const data = this.whiteBuffer.getChannelData(0)
      for (let i = 0; i < whiteLen; i++) data[i] = Math.random() * 2 - 1
    }
    const noise = (buffer: AudioBuffer, offset = 0, rate = 1) => {
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.loop = true
      src.playbackRate.value = rate
      const dur = buffer.duration
      src.start(0, ((offset % dur) + dur) % dur)
      return src
    }
    const gain = (value: number, dest?: AudioNode) => {
      const g = ctx.createGain()
      g.gain.value = value
      if (dest) g.connect(dest)
      return g
    }
    const filter = (type: BiquadFilterType, frequency: number, q = 0.7, dest?: AudioNode) => {
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = frequency
      f.Q.value = q
      if (dest) f.connect(dest)
      return f
    }
    const osc = (type: OscillatorType, frequency: number, dest?: AudioNode) => {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.value = frequency
      if (dest) o.connect(dest)
      return o
    }

    /* ------------------------- Master chain ------------------------- */
    const master = gain(1)
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -8
    limiter.knee.value = 8
    limiter.ratio.value = 12
    limiter.attack.value = 0.003
    limiter.release.value = 0.24
    master.connect(limiter)
    limiter.connect(ctx.destination)
    this.master = master

    this.engineBus = gain(this.settings.engine, master)
    this.envBus = gain(this.settings.environment, master)
    this.cockpitBus = gain(this.settings.cockpit * this.cockpitFactor, master)
    this.fxBus = gain(this.settings.effects, master)
    this.warnBus = gain(this.settings.warning, master)

    /* ------------------------- Piston engine ------------------------- */
    this.pOut = gain(0, this.engineBus)
    this.pLow = filter('lowpass', 320, 0.6)
    this.pAM = gain(0.85)
    this.pLow.connect(this.pAM)
    this.pMix = gain(0.7, this.pLow)

    this.pOscFire = osc('triangle', 24, gain(0.3, this.pMix))
    this.pOscRot = osc('sine', 12, gain(0.45, this.pMix))
    this.pOscFire.start()
    this.pOscRot.start()

    // Exhaust burble: band-passed pink noise with firing-rate amplitude wobble.
    const pNoise = noise(this.pinkBuffer, 0.35, 0.8)
    this.pBand = filter('bandpass', 90, 0.75)
    this.pNoiseGain = gain(0.6)
    pNoise.connect(this.pBand)
    this.pBand.connect(this.pNoiseGain)
    this.pNoiseGain.connect(this.pAM)
    this.pAM.connect(this.pOut)

    this.pLfo = osc('sine', 12)
    this.pLfoGain = gain(0.13)
    this.pLfo.connect(this.pLfoGain)
    this.pLfoGain.connect(this.pAM.gain)
    this.pLfo.start()

    // Prop wash hiss.
    const pHiss = noise(this.pinkBuffer, 1.35, 1.35)
    this.pHissBand = filter('bandpass', 520, 0.6)
    this.pHissGain = gain(0)
    pHiss.connect(this.pHissBand)
    this.pHissBand.connect(this.pHissGain)
    this.pHissGain.connect(this.pOut)

    /* ------------------------- Jet engine ------------------------- */
    this.jOut = gain(0, this.engineBus)
    this.jCoreAM = gain(0.86)
    this.jCoreAM.connect(this.jOut)
    this.jLfo = osc('sine', 22)
    this.jLfoGain = gain(0.1)
    this.jLfo.connect(this.jLfoGain)
    this.jLfoGain.connect(this.jCoreAM.gain)
    this.jLfo.start()

    // Core buzz (low-passed saw = warm rumble, not a buzzsaw).
    this.jCoreLow = filter('lowpass', 260, 0.5)
    this.jCoreGain = gain(0.32)
    this.jCoreLow.connect(this.jCoreGain)
    this.jCoreGain.connect(this.jCoreAM)
    this.jCore = osc('sawtooth', 48, this.jCoreLow)
    this.jCore.start()

    // Low rumble.
    const jRumble = noise(this.pinkBuffer, 0.6, 0.72)
    this.jRumbleLow = filter('lowpass', 170, 0.6)
    this.jRumbleGain = gain(0.7)
    jRumble.connect(this.jRumbleLow)
    this.jRumbleLow.connect(this.jRumbleGain)
    this.jRumbleGain.connect(this.jOut)

    // Fan / exhaust hiss.
    const jHiss = noise(this.whiteBuffer, 0.2, 1)
    this.jHissBand = filter('bandpass', 1100, 0.65)
    this.jHissGain = gain(0.2)
    jHiss.connect(this.jHissBand)
    this.jHissBand.connect(this.jHissGain)
    this.jHissGain.connect(this.jOut)

    // Spool whine (fundamental + 1.48x blade harmonic).
    this.jWhine1Gain = gain(0)
    this.jWhine2Gain = gain(0)
    this.jWhine1 = osc('sine', 600, this.jWhine1Gain)
    this.jWhine2 = osc('triangle', 900, this.jWhine2Gain)
    this.jWhine1Gain.connect(this.jOut)
    this.jWhine2Gain.connect(this.jOut)
    this.jWhine1.start()
    this.jWhine2.start()

    // Sub / low-frequency throb.
    this.jSubGain = gain(0, this.jOut)
    this.jSub = osc('sine', 32, this.jSubGain)
    this.jSub.start()

    // Afterburner roar (F-16 and any future afterburning type).
    const jAb = noise(this.pinkBuffer, 1.9, 0.62)
    this.jAbLow = filter('lowpass', 360, 0.5)
    this.jAbGain = gain(0)
    jAb.connect(this.jAbLow)
    this.jAbLow.connect(this.jAbGain)
    this.jAbGain.connect(this.jOut)

    /* ------------------------- Environment ------------------------- */
    const windSrc = noise(this.pinkBuffer, 0.1, 0.85)
    this.windBand = filter('bandpass', 260, 0.5)
    this.windGain = gain(0.03, this.envBus)
    windSrc.connect(this.windBand)
    this.windBand.connect(this.windGain)

    const windHi = noise(this.whiteBuffer, 0.5, 0.9)
    const windHiFilter = filter('highpass', 1900, 0.4)
    this.windHiGain = gain(0, this.envBus)
    windHi.connect(windHiFilter)
    windHiFilter.connect(this.windHiGain)

    const rainSrc = noise(this.whiteBuffer, 1.1, 1.3)
    const rainFilter = filter('highpass', 1600, 0.4)
    this.rainGain = gain(0, this.envBus)
    rainSrc.connect(rainFilter)
    rainFilter.connect(this.rainGain)
    this.rainGain.gain.value = this.weather.rain * 0.26

    /* ------------------------- Cockpit ambience ------------------------- */
    const ambNoise = noise(this.pinkBuffer, 2.2, 0.55)
    const ambLow = filter('lowpass', 300, 0.5)
    this.ambNoiseGain = gain(0.55)
    ambNoise.connect(ambLow)
    ambLow.connect(this.ambNoiseGain)
    this.ambNoiseGain.connect(this.cockpitBus)
    const ambHum = osc('sine', 104, gain(0.1, this.cockpitBus))
    ambHum.start()

    /* ------------------------- Warnings ------------------------- */
    // Stall horn: gated 9 Hz tone, only audible when stallWarning is set.
    const stallOsc = osc('triangle', 620)
    const stallBand = filter('bandpass', 660, 1.1)
    const stallPulse = gain(0.5)
    const stallLfo = ctx.createOscillator()
    stallLfo.type = 'square'
    stallLfo.frequency.value = 8.5
    const stallLfoGain = gain(0.5)
    stallLfo.connect(stallLfoGain)
    stallLfoGain.connect(stallPulse.gain)
    stallLfo.start()
    this.stallEnv = gain(0, this.warnBus)
    stallOsc.connect(stallBand)
    stallBand.connect(stallPulse)
    stallPulse.connect(this.stallEnv)
    stallOsc.start()

    // Overspeed clacker.
    const overOsc = osc('sawtooth', 190)
    const overBand = filter('bandpass', 430, 1.4)
    const overPulse = gain(0.5)
    const overLfo = ctx.createOscillator()
    overLfo.type = 'square'
    overLfo.frequency.value = 13
    const overLfoGain = gain(0.5)
    overLfo.connect(overLfoGain)
    overLfoGain.connect(overPulse.gain)
    overLfo.start()
    this.overEnv = gain(0, this.warnBus)
    overOsc.connect(overBand)
    overBand.connect(overPulse)
    overPulse.connect(this.overEnv)
    overOsc.start()

    // Gear-up caution tone.
    const gearOsc = osc('triangle', 390)
    const gearFilter = filter('lowpass', 1100, 0.6)
    this.gearEnv = gain(0, this.warnBus)
    gearOsc.connect(gearFilter)
    gearFilter.connect(this.gearEnv)
    gearOsc.start()

    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined)
  }

  /** Called once per render frame while running. */
  update(frame: AudioFrame, dt: number) {
    if (!this.ctx || !this.started) return
    const ctx = this.ctx
    const t = ctx.currentTime
    const dtc = clamp(dt, 0.001, 0.1)
    const spec = this.spec
    const kind = spec.engineKind
    const rpm = clamp(frame.rpmPct, 0, 1.05)
    const thr = clamp(frame.throttle, 0, 1)
    const spd = clamp(frame.airspeedKt, 0, 900)
    const cockpit = !!frame.cockpit

    const set = (param: AudioParam, value: number, tau = 0.08) => {
      param.setTargetAtTime(Number.isFinite(value) ? value : 0, t, tau)
    }

    // Engine start / shutdown envelope + starter cue.
    if (frame.engineOn && this.prevEngineOn === false) this.playStarter()
    this.prevEngineOn = frame.engineOn
    const aliveTarget = frame.engineOn ? 1 : 0
    this.engineLevel += (aliveTarget - this.engineLevel) * (1 - Math.exp(-dtc * 4))
    const alive = this.engineLevel

    if (kind === 'piston') {
      // Four-stroke four-cylinder: two power pulses per revolution.
      const rps = (rpm * spec.maxRpm) / 60
      const fire = Math.max(5, rps * 2)
      const interior = cockpit ? 1 : 0.78
      set(this.pOscFire.frequency, fire, 0.05)
      set(this.pOscRot.frequency, Math.max(2.5, rps), 0.05)
      set(this.pLfo.frequency, Math.max(2.5, rps), 0.06)
      set(this.pLfoGain.gain, 0.1 + 0.08 * rpm, 0.1)
      set(this.pLow.frequency, 130 + rpm * 720 + thr * 260, 0.09)
      set(this.pMix.gain, 0.45 + 0.45 * rpm, 0.1)
      set(this.pBand.frequency, 65 + rpm * 185 + thr * 55, 0.09)
      set(this.pNoiseGain.gain, 0.5 + 0.55 * rpm + 0.25 * thr, 0.1)
      set(this.pHissBand.frequency, 420 + rpm * 900 + thr * 500, 0.09)
      set(this.pHissGain.gain, 0.03 + 0.09 * rpm + 0.14 * thr, 0.1)
      set(this.pOut.gain, alive * (0.12 + 0.4 * rpm + 0.2 * thr) * interior, 0.08)
      // Keep the jet branch silent (it is built but unused).
      set(this.jOut.gain, 0, 0.05)
    } else {
      const turbojet = kind === 'turbojet'
      const core = (turbojet ? 68 : 42) + rpm * (turbojet ? 155 : 84)
      const fanHiss = turbojet ? 0.6 : 1
      const interior = cockpit ? 0.95 : 0.82
      const whine1 = (turbojet ? 760 : 460) + rpm * (turbojet ? 2500 : 1850)
      set(this.jCore.frequency, core, 0.12)
      set(this.jLfo.frequency, core * 0.5, 0.12)
      set(this.jLfoGain.gain, 0.07, 0.12)
      set(this.jCoreLow.frequency, 160 + rpm * 880 + thr * 460, 0.1)
      set(this.jCoreGain.gain, 0.25 + 0.25 * thr, 0.12)
      set(this.jRumbleLow.frequency, 105 + rpm * 290 + thr * 160, 0.1)
      set(this.jRumbleGain.gain, 0.45 + 0.55 * rpm + 0.5 * thr, 0.12)
      set(this.jHissBand.frequency, 620 + rpm * 2000 + thr * 850, 0.1)
      set(this.jHissGain.gain, (0.08 + 0.42 * rpm + 0.42 * thr) * fanHiss, 0.1)
      set(this.jWhine1.frequency, whine1, 0.16)
      set(this.jWhine2.frequency, whine1 * 1.482, 0.16)
      set(this.jWhine1Gain.gain, alive * (0.012 + rpm * rpm * 0.085 + thr * 0.03), 0.12)
      set(this.jWhine2Gain.gain, alive * (rpm * rpm * 0.025), 0.12)
      set(this.jSub.frequency, 28 + rpm * 30, 0.16)
      set(this.jSubGain.gain, alive * (0.08 + 0.2 * rpm + 0.18 * thr), 0.12)
      const ab = spec.hasAfterburner ? clamp(frame.afterburner, 0, 1) : 0
      set(this.jAbLow.frequency, 260 + ab * 540, 0.1)
      set(this.jAbGain.gain, alive * ab * 0.8, 0.08)
      set(this.jOut.gain, alive * (0.17 + 0.42 * rpm + 0.22 * thr) * interior, 0.1)
      set(this.pOut.gain, 0, 0.05)
    }

    /* ------------------------- Wind, rain, ambience ------------------------- */
    const windBase = this.weather.windSpeed / 60
    const windLevel = Math.pow(clamp(spd / 220, 0, 1), 1.35) + windBase * 0.18
    const exterior = cockpit ? 0.42 : 1
    set(this.windGain.gain, (0.018 + windLevel * 0.26) * exterior, 0.15)
    set(this.windBand.frequency, 150 + Math.min(1900, spd * 6.5), 0.15)
    set(this.windHiGain.gain, Math.pow(clamp(spd / 300, 0, 1), 1.6) * 0.09 * exterior, 0.15)
    set(this.rainGain.gain, this.weather.rain * (cockpit ? 0.18 : 0.26), 0.2)
    set(this.ambNoiseGain.gain, 0.45 + Math.min(1, spd / 200) * 0.75, 0.2)

    this.cockpitFactor = cockpit ? 0.55 : 0.05
    set(this.cockpitBus.gain, this.settings.cockpit * this.cockpitFactor, 0.18)

    /* ------------------------- Warnings ------------------------- */
    set(this.stallEnv.gain, frame.stallWarning ? 0.13 : 0, 0.03)
    set(this.overEnv.gain, frame.overspeed ? 0.065 : 0, 0.05)
    set(this.gearEnv.gain, frame.gearWarning ? 0.045 : 0, 0.09)
  }

  /* ------------------------------------------------------------------ */
  /* One-shots                                                           */
  /* ------------------------------------------------------------------ */

  /** Short starter crank/whirr played on the engine-start transition. */
  private playStarter() {
    if (!this.ctx || !this.started) return
    const ctx = this.ctx
    const t = ctx.currentTime
    const piston = this.spec.engineKind === 'piston'
    const dur = piston ? 0.75 : 1.25
    // Crank / air-starter whine.
    const osc = ctx.createOscillator()
    osc.type = piston ? 'triangle' : 'sawtooth'
    const f0 = piston ? 62 : 120
    const f1 = piston ? 88 : 240
    osc.frequency.setValueAtTime(f0, t)
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.75)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = piston ? 420 : 900
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.035, t + 0.08)
    g.gain.setValueAtTime(0.035, t + dur * 0.72)
    g.gain.exponentialRampToValueAtTime(0.0002, t + dur)
    osc.connect(lp)
    lp.connect(g)
    g.connect(this.fxBus)
    osc.start(t)
    osc.stop(t + dur + 0.05)

    // Starter air / gear noise.
    const src = ctx.createBufferSource()
    src.buffer = this.pinkBuffer
    src.loop = true
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = piston ? 210 : 640
    band.Q.value = 0.8
    const ng = ctx.createGain()
    ng.gain.setValueAtTime(0.0001, t)
    ng.gain.exponentialRampToValueAtTime(piston ? 0.09 : 0.075, t + 0.05)
    ng.gain.exponentialRampToValueAtTime(0.0002, t + dur)
    src.connect(band)
    band.connect(ng)
    ng.connect(this.fxBus)
    src.start(t, 0)
    src.stop(t + dur + 0.05)
  }

  /** Mechanical thump / whirr for gear, flaps, touchdown, crash and UI clicks. */
  playClunk(kind: 'gear' | 'flaps' | 'touchdown' | 'crash' | 'click', intensity = 1) {
    if (!this.ctx || !this.started) return
    const ctx = this.ctx
    const t = ctx.currentTime

    if (kind === 'click') {
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(920, t)
      osc.frequency.exponentialRampToValueAtTime(620, t + 0.035)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.028, t)
      g.gain.exponentialRampToValueAtTime(0.0004, t + 0.045)
      osc.connect(g)
      g.connect(this.fxBus)
      osc.start(t)
      osc.stop(t + 0.06)
      return
    }

    if (kind === 'gear' || kind === 'flaps') {
      const dur = kind === 'gear' ? 0.85 : 0.95
      // Hydraulic / electric motor whirr.
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      const f0 = kind === 'gear' ? 64 : 96
      const f1 = kind === 'gear' ? 92 : 128
      osc.frequency.setValueAtTime(f0, t)
      osc.frequency.linearRampToValueAtTime(f1, t + dur)
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = kind === 'gear' ? 380 : 460
      const g = ctx.createGain()
      const peak = kind === 'gear' ? 0.032 : 0.022
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(peak, t + 0.07)
      g.gain.setValueAtTime(peak, t + dur * 0.72)
      g.gain.linearRampToValueAtTime(0, t + dur)
      osc.connect(lp)
      lp.connect(g)
      g.connect(this.fxBus)
      osc.start(t)
      osc.stop(t + dur + 0.05)
      // Lock thunk at the end.
      const thunk = ctx.createOscillator()
      thunk.type = 'sine'
      thunk.frequency.setValueAtTime(kind === 'gear' ? 74 : 90, t + dur * 0.86)
      thunk.frequency.exponentialRampToValueAtTime(38, t + dur * 0.86 + 0.14)
      const tg = ctx.createGain()
      const ts = t + dur * 0.86
      tg.gain.setValueAtTime(0.0001, ts)
      tg.gain.exponentialRampToValueAtTime(kind === 'gear' ? 0.11 : 0.045, ts + 0.012)
      tg.gain.exponentialRampToValueAtTime(0.0002, ts + 0.16)
      thunk.connect(tg)
      tg.connect(this.fxBus)
      thunk.start(ts)
      thunk.stop(ts + 0.2)
      return
    }

    /* Touchdown / crash noise burst + low thud. */
    const crash = kind === 'crash'
    const dur = crash ? 1.5 : 0.42
    const sink = clamp(intensity, 0, 10)
    const src = ctx.createBufferSource()
    src.buffer = this.whiteBuffer
    src.loop = true
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(crash ? 1600 : 320 + sink * 70, t)
    lp.frequency.exponentialRampToValueAtTime(crash ? 180 : 140, t + dur)
    const ng = ctx.createGain()
    const peak = crash ? 0.5 : Math.min(0.34, 0.08 + sink * 0.07)
    ng.gain.setValueAtTime(0.0001, t)
    ng.gain.exponentialRampToValueAtTime(peak, t + 0.012)
    ng.gain.exponentialRampToValueAtTime(0.0003, t + dur)
    src.connect(lp)
    lp.connect(ng)
    ng.connect(this.fxBus)
    src.start(t, 0)
    src.stop(t + dur + 0.05)

    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(crash ? 58 : 68, t)
    osc.frequency.exponentialRampToValueAtTime(crash ? 26 : 36, t + dur * 0.8)
    const og = ctx.createGain()
    og.gain.setValueAtTime(0.0001, t)
    og.gain.exponentialRampToValueAtTime(peak * 0.95, t + 0.01)
    og.gain.exponentialRampToValueAtTime(0.0003, t + dur * 0.9)
    osc.connect(og)
    og.connect(this.fxBus)
    osc.start(t)
    osc.stop(t + dur + 0.05)

    // Tyre chirp on touchdown.
    if (!crash) {
      const chirp = ctx.createBufferSource()
      chirp.buffer = this.whiteBuffer
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 1500
      bp.Q.value = 2.2
      const cg = ctx.createGain()
      cg.gain.setValueAtTime(0.0001, t)
      cg.gain.exponentialRampToValueAtTime(0.045 * Math.min(1, 0.4 + sink * 0.16), t + 0.015)
      cg.gain.exponentialRampToValueAtTime(0.0002, t + 0.16)
      chirp.connect(bp)
      bp.connect(cg)
      cg.connect(this.fxBus)
      chirp.start(t, 0.1)
      chirp.stop(t + 0.2)
    }
  }

  /** Positive / negative chime for completed objectives and warnings. */
  playChime(success = true) {
    if (!this.ctx || !this.started) return
    const ctx = this.ctx
    const t = ctx.currentTime
    const notes = success ? [523.25, 659.25, 783.99, 1046.5] : [392, 329.63, 261.63]
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = f
      const g = ctx.createGain()
      const st = t + i * 0.085
      g.gain.setValueAtTime(0, st)
      g.gain.linearRampToValueAtTime(0.075, st + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0005, st + 0.55)
      osc.connect(g)
      g.connect(this.warnBus)
      osc.start(st)
      osc.stop(st + 0.6)
    })
  }

  dispose() {
    if (this.ctx) {
      try {
        void this.ctx.close().catch(() => undefined)
      } catch {
        /* ignore */
      }
    }
    this.ctx = null
    this.started = false
  }
}
