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
}

export interface AudioSettings {
  master: number
  engine: number
  wind: number
  warning: number
}

/**
 * Fully synthesised soundscape built on the Web Audio API — no audio assets.
 * Bus layout: engine / wind+rain / cockpit ambience / warnings -> master -> limiter -> output.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null
  private started = false
  private spec: AircraftSpec
  private weather: WeatherPreset

  private master!: GainNode
  private engineBus!: GainNode
  private windBus!: GainNode
  private warnBus!: GainNode
  private ambBus!: GainNode

  // engine graph
  private engGain!: GainNode
  private engFilter!: BiquadFilterNode
  private oscA!: OscillatorNode
  private oscB!: OscillatorNode
  private oscWhine!: OscillatorNode
  private whineGain!: GainNode
  private oscWhine2!: OscillatorNode
  private whine2Gain!: GainNode
  private engNoiseGain!: GainNode
  private engNoiseFilter!: BiquadFilterNode
  private subOsc!: OscillatorNode
  private subGain!: GainNode
  private abGain!: GainNode
  private abNoiseGain!: GainNode
  private abNoiseFilter!: BiquadFilterNode
  private lfo!: OscillatorNode
  private lfoGain!: GainNode

  // wind / rain
  private windGain!: GainNode
  private windFilter!: BiquadFilterNode
  private rainGain!: GainNode
  private rainFilter!: BiquadFilterNode

  // ambience & warnings
  private ambOsc!: OscillatorNode
  private ambGain!: GainNode
  private stallGain!: GainNode
  private stallOsc!: OscillatorNode
  private stallLfo!: OscillatorNode
  private overGain!: GainNode
  private overOsc!: OscillatorNode

  private settings: AudioSettings
  private noiseBuffer: AudioBuffer | null = null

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
    if (!this.ctx || !this.master) return
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(settings.master, t, 0.08)
    this.engineBus.gain.setTargetAtTime(settings.engine, t, 0.08)
    this.windBus.gain.setTargetAtTime(settings.wind, t, 0.08)
    this.warnBus.gain.setTargetAtTime(settings.warning, t, 0.08)
  }

  /** Must be called from a user gesture (click / key press). */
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

    // Noise source buffer (pink-ish)
    const len = ctx.sampleRate * 3
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    let b0 = 0
    let b1 = 0
    let b2 = 0
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1
      b0 = 0.99765 * b0 + white * 0.099046
      b1 = 0.963 * b1 + white * 0.2965164
      b2 = 0.57 * b2 + white * 1.0526913
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.22
    }
    this.noiseBuffer = buf

    const master = ctx.createGain()
    master.gain.value = this.settings.master
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -10
    limiter.knee.value = 12
    limiter.ratio.value = 6
    limiter.attack.value = 0.004
    limiter.release.value = 0.2
    master.connect(limiter)
    limiter.connect(ctx.destination)
    this.master = master

    const makeBus = (v: number) => {
      const g = ctx.createGain()
      g.gain.value = v
      g.connect(master)
      return g
    }
    this.engineBus = makeBus(this.settings.engine)
    this.windBus = makeBus(this.settings.wind)
    this.warnBus = makeBus(this.settings.warning)
    this.ambBus = makeBus(0.5)

    const noise = (offset = 0) => {
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.loop = true
      src.loopStart = 0
      src.loopEnd = len / ctx.sampleRate
      src.start(0, offset % (len / ctx.sampleRate))
      return src
    }

    const kind = this.spec.engineKind

    /* ------------------------- Engine core ------------------------- */
    this.engFilter = ctx.createBiquadFilter()
    this.engFilter.type = 'lowpass'
    this.engFilter.frequency.value = 600
    this.engFilter.Q.value = 0.8
    this.engGain = ctx.createGain()
    this.engGain.gain.value = 0
    this.engFilter.connect(this.engGain)
    this.engGain.connect(this.engineBus)

    this.oscA = ctx.createOscillator()
    this.oscB = ctx.createOscillator()
    this.oscA.type = kind === 'piston' ? 'sawtooth' : 'sawtooth'
    this.oscB.type = kind === 'piston' ? 'square' : 'triangle'
    this.oscA.frequency.value = kind === 'piston' ? 32 : 55
    this.oscB.frequency.value = kind === 'piston' ? 16 : 82
    const aGain = ctx.createGain()
    aGain.gain.value = kind === 'piston' ? 0.35 : 0.5
    const bGain = ctx.createGain()
    bGain.gain.value = kind === 'piston' ? 0.2 : 0.45
    this.oscA.connect(aGain)
    this.oscB.connect(bGain)
    aGain.connect(this.engFilter)
    bGain.connect(this.engFilter)
    this.oscA.start()
    this.oscB.start()

    // Propeller / fan buzz amplitude modulation
    this.lfo = ctx.createOscillator()
    this.lfoGain = ctx.createGain()
    this.lfo.type = 'sine'
    this.lfo.frequency.value = kind === 'piston' ? 40 : 22
    this.lfoGain.gain.value = kind === 'piston' ? 0.18 : 0.05
    const engAmp = ctx.createGain()
    engAmp.gain.value = 1
    this.engFilter.disconnect()
    this.engFilter.connect(engAmp)
    engAmp.connect(this.engGain)
    engAmp.gain.value = 0.72
    this.lfo.connect(this.lfoGain)
    this.lfoGain.connect(engAmp.gain)
    this.lfo.start()

    // Core rumble / combustion noise
    const engNoise = noise(0.4)
    this.engNoiseFilter = ctx.createBiquadFilter()
    this.engNoiseFilter.type = 'bandpass'
    this.engNoiseFilter.frequency.value = kind === 'piston' ? 140 : 320
    this.engNoiseFilter.Q.value = kind === 'piston' ? 0.8 : 1.2
    this.engNoiseGain = ctx.createGain()
    this.engNoiseGain.gain.value = 0
    engNoise.connect(this.engNoiseFilter)
    this.engNoiseFilter.connect(this.engNoiseGain)
    this.engNoiseGain.connect(this.engineBus)

    // Whine layers (turbines / gearbox)
    this.oscWhine = ctx.createOscillator()
    this.oscWhine.type = 'sine'
    this.oscWhine.frequency.value = 900
    this.whineGain = ctx.createGain()
    this.whineGain.gain.value = 0
    this.oscWhine.connect(this.whineGain)
    this.whineGain.connect(this.engineBus)
    this.oscWhine.start()

    this.oscWhine2 = ctx.createOscillator()
    this.oscWhine2.type = 'triangle'
    this.oscWhine2.frequency.value = 2400
    this.whine2Gain = ctx.createGain()
    this.whine2Gain.gain.value = 0
    this.oscWhine2.connect(this.whine2Gain)
    this.whine2Gain.connect(this.engineBus)
    this.oscWhine2.start()

    // Low sub for jets / afterburner
    this.subOsc = ctx.createOscillator()
    this.subOsc.type = 'sine'
    this.subOsc.frequency.value = 38
    this.subGain = ctx.createGain()
    this.subGain.gain.value = 0
    this.subOsc.connect(this.subGain)
    this.subGain.connect(this.engineBus)
    this.subOsc.start()

    // Afterburner roar
    const abNoise = noise(1.1)
    this.abNoiseFilter = ctx.createBiquadFilter()
    this.abNoiseFilter.type = 'lowpass'
    this.abNoiseFilter.frequency.value = 520
    this.abNoiseFilter.Q.value = 0.6
    this.abNoiseGain = ctx.createGain()
    this.abNoiseGain.gain.value = 0
    abNoise.connect(this.abNoiseFilter)
    this.abNoiseFilter.connect(this.abNoiseGain)
    this.abNoiseGain.connect(this.engineBus)
    this.abGain = this.abNoiseGain

    /* ------------------------- Wind + rain ------------------------- */
    const windNoise = noise(0.2)
    this.windFilter = ctx.createBiquadFilter()
    this.windFilter.type = 'bandpass'
    this.windFilter.frequency.value = 350
    this.windFilter.Q.value = 0.55
    this.windGain = ctx.createGain()
    this.windGain.gain.value = 0.04
    windNoise.connect(this.windFilter)
    this.windFilter.connect(this.windGain)
    this.windGain.connect(this.windBus)

    const windNoise2 = noise(1.7)
    const windHigh = ctx.createBiquadFilter()
    windHigh.type = 'highpass'
    windHigh.frequency.value = 2200
    const windHighGain = ctx.createGain()
    windHighGain.gain.value = 0.006
    windNoise2.connect(windHigh)
    windHigh.connect(windHighGain)
    windHighGain.connect(this.windBus)
    this.windHighGain = windHighGain

    const rainNoise = noise(2.2)
    this.rainFilter = ctx.createBiquadFilter()
    this.rainFilter.type = 'highpass'
    this.rainFilter.frequency.value = 1800
    this.rainGain = ctx.createGain()
    this.rainGain.gain.value = 0
    rainNoise.connect(this.rainFilter)
    this.rainFilter.connect(this.rainGain)
    this.rainGain.connect(this.ambBus)

    /* ------------------------- Cockpit ambience ------------------------- */
    this.ambOsc = ctx.createOscillator()
    this.ambOsc.type = 'sine'
    this.ambOsc.frequency.value = 118
    this.ambGain = ctx.createGain()
    this.ambGain.gain.value = 0.025
    this.ambOsc.connect(this.ambGain)
    this.ambGain.connect(this.ambBus)
    this.ambOsc.start()

    /* ------------------------- Warnings ------------------------- */
    this.stallOsc = ctx.createOscillator()
    this.stallOsc.type = 'square'
    this.stallOsc.frequency.value = 640
    const stallTone = ctx.createBiquadFilter()
    stallTone.type = 'bandpass'
    stallTone.frequency.value = 700
    stallTone.Q.value = 1.4
    this.stallGain = ctx.createGain()
    this.stallGain.gain.value = 0
    this.stallOsc.connect(stallTone)
    stallTone.connect(this.stallGain)
    this.stallGain.connect(this.warnBus)
    this.stallOsc.start()
    this.stallLfo = ctx.createOscillator()
    this.stallLfo.type = 'square'
    this.stallLfo.frequency.value = 9
    const stallLfoGain = ctx.createGain()
    stallLfoGain.gain.value = 0.5
    this.stallLfo.connect(stallLfoGain)
    stallLfoGain.connect(this.stallGain.gain)
    this.stallLfo.start()

    this.overOsc = ctx.createOscillator()
    this.overOsc.type = 'sawtooth'
    this.overOsc.frequency.value = 210
    const overTone = ctx.createBiquadFilter()
    overTone.type = 'lowpass'
    overTone.frequency.value = 480
    this.overGain = ctx.createGain()
    this.overGain.gain.value = 0
    this.overOsc.connect(overTone)
    overTone.connect(this.overGain)
    this.overGain.connect(this.warnBus)
    this.overOsc.start()

    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined)
    this.applyWeather()
  }

  private windHighGain!: GainNode

  private applyWeather() {
    if (!this.ctx) return
    this.rainGain.gain.value = this.weather.rain * 0.24
    this.rainFilter.frequency.value = 1400 + this.weather.rain * 1500
  }

  setPaused(paused: boolean) {
    if (!this.ctx || !this.master) return
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(paused ? 0 : this.settings.master, t, 0.12)
  }

  update(frame: AudioFrame, dt: number, smoothSpeed = 6) {
    if (!this.ctx || !this.started) return
    const ctx = this.ctx
    const t = ctx.currentTime
    const k = Math.min(1, dt * smoothSpeed)
    const kind = this.spec.engineKind
    const rpm = Math.max(0, Math.min(1.05, frame.rpmPct))
    const thr = Math.max(0, Math.min(1, frame.throttle))
    const spd = Math.max(0, Math.min(600, frame.airspeedKt))
    const alive = frame.engineOn ? 1 : 0

    const set = (param: AudioParam, value: number, tau = 0.06) => {
      param.setTargetAtTime(Number.isFinite(value) ? value : 0, t, tau)
    }

    if (kind === 'piston') {
      // Firing frequency: 4-cylinder boxer = 2 pulses per rev
      const fire = (28 + rpm * 92 * (0.96 + thr * 0.08)) * alive
      this.oscA.frequency.setTargetAtTime(fire, t, 0.08)
      this.oscB.frequency.setTargetAtTime(fire * 0.5, t, 0.08)
      this.lfo.frequency.setTargetAtTime(fire * 0.5, t, 0.08)
      this.engFilter.frequency.setTargetAtTime(340 + rpm * 900 + thr * 500, t, 0.08)
      this.engGain.gain.setTargetAtTime(alive * (0.06 + rpm * 0.2 + thr * 0.17), t, 0.08)
      this.engNoiseFilter.frequency.setTargetAtTime(90 + rpm * 190 + thr * 80, t, 0.1)
      this.engNoiseGain.gain.setTargetAtTime(alive * (0.05 + rpm * 0.16 + thr * 0.14), t, 0.08)
      this.whineGain.gain.setTargetAtTime(alive * rpm * 0.012, t, 0.1)
      this.oscWhine.frequency.setTargetAtTime(420 + rpm * 520, t, 0.1)
      this.subGain.gain.setTargetAtTime(0, t, 0.1)
      this.whine2Gain.gain.setTargetAtTime(0, t, 0.1)
      this.abGain.gain.setTargetAtTime(0, t, 0.1)
    } else {
      // Turbofan / turbojet: spool frequency, hiss and whine
      const base = kind === 'turbojet' ? 72 : 46
      const span = kind === 'turbojet' ? 150 : 88
      const core = (base + rpm * span) * (0.9 + thr * 0.12)
      this.oscA.frequency.setTargetAtTime(core * alive, t, 0.14)
      this.oscB.frequency.setTargetAtTime(core * 1.51 * alive, t, 0.14)
      this.lfo.frequency.setTargetAtTime(core * 0.5, t, 0.14)
      this.engFilter.frequency.setTargetAtTime(220 + rpm * 1100 + thr * 600, t, 0.1)
      this.engGain.gain.setTargetAtTime(alive * (0.05 + rpm * 0.15 + thr * 0.16), t, 0.12)
      this.engNoiseFilter.frequency.setTargetAtTime(180 + rpm * 780 + thr * 520, t, 0.12)
      this.engNoiseGain.gain.setTargetAtTime(alive * (0.04 + rpm * 0.2 + thr * 0.26), t, 0.1)
      this.oscWhine.frequency.setTargetAtTime((620 + rpm * 2300) * alive, t, 0.2)
      this.whineGain.gain.setTargetAtTime(alive * (0.008 + rpm * 0.03 + thr * 0.012), t, 0.12)
      this.oscWhine2.frequency.setTargetAtTime((1700 + rpm * 3600) * alive, t, 0.2)
      this.whine2Gain.gain.setTargetAtTime(alive * rpm * 0.007, t, 0.12)
      this.subOsc.frequency.setTargetAtTime(30 + rpm * 34, t, 0.2)
      this.subGain.gain.setTargetAtTime(alive * (0.06 + rpm * 0.2 + thr * 0.16), t, 0.12)
      const ab = kind === 'turbojet' ? frame.afterburner : 0
      this.abNoiseFilter.frequency.setTargetAtTime(380 + ab * 560, t, 0.1)
      this.abNoiseGain.gain.setTargetAtTime(alive * ab * 0.62, t, 0.07)
    }

    // Wind noise scales with airspeed and gusts
    const windBase = this.weather.windSpeed / 60
    const windLevel = Math.pow(Math.min(1, spd / 190), 1.4) + windBase * 0.25
    set(this.windGain.gain, 0.035 + windLevel * 0.26, 0.15)
    set(this.windFilter.frequency, 260 + Math.min(2200, spd * 5.5), 0.15)
    set(this.windHighGain.gain, windLevel * 0.03, 0.15)

    // Warnings
    const stall = frame.stallWarning && frame.engineOn
    set(this.stallGain.gain, stall ? 0.16 : 0, 0.03)
    this.stallOsc.frequency.setTargetAtTime(stall ? 620 + Math.sin(t * 22) * 40 : 640, t, 0.02)
    set(this.overGain.gain, frame.overspeed ? 0.08 : 0, 0.05)

    void k
  }

  /** Short mechanical thump for gear / flaps / touchdown. */
  playClunk(kind: 'gear' | 'flaps' | 'touchdown' | 'crash' | 'click', intensity = 1) {
    if (!this.ctx || !this.started) return
    const ctx = this.ctx
    const t = ctx.currentTime
    if (kind === 'flaps') {
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(120, t)
      osc.frequency.linearRampToValueAtTime(150, t + 0.9)
      const filt = ctx.createBiquadFilter()
      filt.type = 'lowpass'
      filt.frequency.value = 480
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(0.05, t + 0.08)
      g.gain.setValueAtTime(0.05, t + 0.75)
      g.gain.linearRampToValueAtTime(0, t + 1.0)
      osc.connect(filt)
      filt.connect(g)
      g.connect(this.engineBus)
      osc.start(t)
      osc.stop(t + 1.05)
      return
    }
    if (kind === 'click') {
      const osc = ctx.createOscillator()
      osc.type = 'square'
      osc.frequency.value = 980
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.035, t)
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.05)
      osc.connect(g)
      g.connect(this.warnBus)
      osc.start(t)
      osc.stop(t + 0.06)
      return
    }
    if (!this.noiseBuffer) return
    const dur = kind === 'touchdown' ? 0.5 : kind === 'crash' ? 1.6 : 0.35
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const filt = ctx.createBiquadFilter()
    filt.type = 'lowpass'
    filt.frequency.value = kind === 'touchdown' ? 260 + intensity * 240 : kind === 'crash' ? 1800 : 300
    const g = ctx.createGain()
    const peak = kind === 'touchdown' ? 0.32 * Math.min(1.8, 0.4 + intensity) : kind === 'crash' ? 0.6 : 0.3
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(peak, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
    src.connect(filt)
    filt.connect(g)
    g.connect(this.engineBus)
    src.start(t)
    src.stop(t + dur + 0.05)
    // low thud
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(kind === 'touchdown' ? 70 : 55, t)
    osc.frequency.exponentialRampToValueAtTime(32, t + dur)
    const og = ctx.createGain()
    og.gain.setValueAtTime(peak * 0.9, t)
    og.gain.exponentialRampToValueAtTime(0.0008, t + dur)
    osc.connect(og)
    og.connect(this.engineBus)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }

  /** Positive chime for completed objectives. */
  playChime(success = true) {
    if (!this.ctx || !this.started) return
    const ctx = this.ctx
    const t = ctx.currentTime
    const notes = success ? [660, 880, 1320] : [440, 330]
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = f
      const g = ctx.createGain()
      const st = t + i * 0.1
      g.gain.setValueAtTime(0, st)
      g.gain.linearRampToValueAtTime(0.08, st + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0006, st + 0.5)
      osc.connect(g)
      g.connect(this.warnBus)
      osc.start(st)
      osc.stop(st + 0.55)
    })
  }

  dispose() {
    if (this.ctx) {
      try {
        this.ctx.close()
      } catch {
        /* ignore */
      }
    }
    this.ctx = null
    this.started = false
  }
}
