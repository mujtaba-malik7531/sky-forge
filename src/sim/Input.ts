import type { FlightEnvironment } from './physics'

export type SimAction =
  | 'gear'
  | 'flapsUp'
  | 'flapsDown'
  | 'airbrake'
  | 'camera'
  | 'pause'
  | 'hud'
  | 'engine'
  | 'help'
  | 'reset'
  | 'brake'
  | 'apMaster'
  | 'apLateral'
  | 'apVertical'
  | 'apHeadingLeft'
  | 'apHeadingRight'

export interface InputCallbacks {
  onAction(action: SimAction): void
}

export interface FlightInputs {
  pitch: number
  roll: number
  yaw: number
  throttle: number
  airbrake: number
  brake: boolean
}

export interface InputSettings {
  sensitivity: number
  invertPitch: boolean
  invertRoll: boolean
  invertYaw: boolean
  enabled: boolean
}

const AXIS_RESPONSE = 4.5

/**
 * Keyboard / mouse / gamepad input with rate-limited axes so digital keys feel analogue.
 */
export class InputManager {
  private keys = new Set<string>()
  private callbacks: InputCallbacks
  private settings: InputSettings
  private canvas: HTMLCanvasElement

  // smoothed analogue values
  pitch = 0
  roll = 0
  yaw = 0
  throttle = 0
  airbrake = 0
  brake = false
  private targetPitch = 0
  private targetRoll = 0
  private targetYaw = 0
  private virtualPitch = 0
  private virtualRoll = 0
  private virtualYaw = 0
  private prevButtons: boolean[] = []
  private hasGamepad = false

  // mouse look / orbit
  dragDX = 0
  dragDY = 0
  wheel = 0
  dragging = false
  doubleClick = false
  private lastX = 0
  private lastY = 0
  private pointerId: number | null = null

  private onKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e)
  private onKeyUp = (e: KeyboardEvent) => this.handleKeyUp(e)
  private onBlur = () => {
    this.keys.clear()
    this.dragging = false
  }
  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return
    this.dragging = true
    this.pointerId = e.pointerId
    this.lastX = e.clientX
    this.lastY = e.clientY
    try {
      this.canvas.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }
  private onPointerMove = (e: PointerEvent) => {
    if (!this.dragging || e.pointerId !== this.pointerId) return
    this.dragDX += e.clientX - this.lastX
    this.dragDY += e.clientY - this.lastY
    this.lastX = e.clientX
    this.lastY = e.clientY
  }
  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return
    this.dragging = false
    this.pointerId = null
    try {
      this.canvas.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }
  private onWheel = (e: WheelEvent) => {
    e.preventDefault()
    this.wheel += Math.sign(e.deltaY)
  }
  private onDblClick = () => {
    this.doubleClick = true
  }
  private onContextMenu = (e: Event) => e.preventDefault()

  constructor(canvas: HTMLCanvasElement, settings: InputSettings, callbacks: InputCallbacks) {
    this.canvas = canvas
    this.settings = settings
    this.callbacks = callbacks
    window.addEventListener('keydown', this.onKeyDown, { passive: false })
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerup', this.onPointerUp)
    canvas.addEventListener('pointercancel', this.onPointerUp)
    canvas.addEventListener('wheel', this.onWheel, { passive: false })
    canvas.addEventListener('dblclick', this.onDblClick)
    canvas.addEventListener('contextmenu', this.onContextMenu)
  }

  setSettings(settings: InputSettings) {
    this.settings = settings
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('blur', this.onBlur)
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerup', this.onPointerUp)
    this.canvas.removeEventListener('pointercancel', this.onPointerUp)
    this.canvas.removeEventListener('wheel', this.onWheel)
    this.canvas.removeEventListener('dblclick', this.onDblClick)
    this.canvas.removeEventListener('contextmenu', this.onContextMenu)
  }

  private isTypingTarget(e: KeyboardEvent): boolean {
    const t = e.target as HTMLElement | null
    if (!t) return false
    const tag = t.tagName
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable
  }

  private handleKeyDown(e: KeyboardEvent) {
    if (this.isTypingTarget(e)) return
    const code = e.code
    // Prevent page scrolling / browser shortcuts while flying
    if (
      [
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Space',
        'Tab',
        'ShiftLeft',
        'ShiftRight',
        'ControlLeft',
        'ControlRight',
      ].includes(code)
    ) {
      if (this.settings.enabled) e.preventDefault()
    }
    if (!this.settings.enabled) return
    const first = !this.keys.has(code)
    this.keys.add(code)
    if (e.repeat || !first) return
    switch (code) {
      case 'KeyG':
        this.callbacks.onAction('gear')
        break
      case 'KeyF':
        this.callbacks.onAction(e.shiftKey ? 'flapsUp' : 'flapsDown')
        break
      case 'KeyV':
        this.callbacks.onAction('flapsUp')
        break
      case 'KeyB':
        this.callbacks.onAction('airbrake')
        break
      case 'KeyX':
        this.callbacks.onAction('brake')
        break
      case 'KeyC':
        this.callbacks.onAction('camera')
        break
      case 'KeyH':
        this.callbacks.onAction('hud')
        break
      case 'KeyI':
        this.callbacks.onAction('engine')
        break
      case 'Slash':
      case 'F1':
        e.preventDefault()
        this.callbacks.onAction('help')
        break
      case 'KeyR':
        this.callbacks.onAction('reset')
        break
      case 'KeyZ':
        this.callbacks.onAction('apMaster')
        break
      case 'KeyT':
        this.callbacks.onAction('apLateral')
        break
      case 'KeyY':
        this.callbacks.onAction('apVertical')
        break
      case 'BracketLeft':
        this.callbacks.onAction('apHeadingLeft')
        break
      case 'BracketRight':
        this.callbacks.onAction('apHeadingRight')
        break
    }
  }

  private handleKeyUp(e: KeyboardEvent) {
    this.keys.delete(e.code)
  }

  setThrottle(value: number) {
    this.throttle = Math.max(0, Math.min(1, value))
  }

  /** Touch joystick / external controller axes, -1..1. */
  setVirtual(pitch: number, roll: number, yaw: number) {
    this.virtualPitch = Math.max(-1, Math.min(1, pitch))
    this.virtualRoll = Math.max(-1, Math.min(1, roll))
    this.virtualYaw = Math.max(-1, Math.min(1, yaw))
  }

  isKeyDown(code: string) {
    return this.keys.has(code)
  }

  setEnabled(enabled: boolean) {
    this.settings = { ...this.settings, enabled }
    if (!enabled) {
      this.keys.clear()
      this.dragging = false
    }
  }

  update(dt: number) {
    const keys = this.keys
    const enabled = this.settings.enabled
    let p = 0
    let r = 0
    let y = 0

    if (enabled) {
      // W pushes (nose down), S pulls (nose up) — stick convention
      if (keys.has('KeyW')) p -= 1
      if (keys.has('KeyS')) p += 1
      // Arrow keys: friendly alternative (Up climbs, Down descends)
      if (keys.has('ArrowUp')) p += 1
      if (keys.has('ArrowDown')) p -= 1
      if (keys.has('KeyA')) r -= 1
      if (keys.has('KeyD')) r += 1
      if (keys.has('ArrowLeft')) r -= 1
      if (keys.has('ArrowRight')) r += 1
      if (keys.has('KeyQ')) y -= 1
      if (keys.has('KeyE')) y += 1

      if (keys.has('ShiftLeft') || keys.has('ShiftRight')) {
        this.throttle = Math.min(1, this.throttle + dt * 0.5)
      }
      if (keys.has('ControlLeft') || keys.has('ControlRight')) {
        this.throttle = Math.max(0, this.throttle - dt * 0.5)
      }
      this.brake = keys.has('Space')
    } else {
      this.brake = false
    }

    /* ---------------- Gamepad ---------------- */
    let gpPitch = 0
    let gpRoll = 0
    let gpYaw = 0
    let gpThrottleDelta = 0
    let gpBrake = false
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : []
      const pad = pads && pads.length ? Array.from(pads).find((g) => g && g.connected) : null
      this.hasGamepad = !!pad
      if (pad && enabled) {
        const dead = (v: number) => (Math.abs(v) < 0.08 ? 0 : (v - Math.sign(v) * 0.08) / 0.92)
        gpRoll += dead(pad.axes[0] ?? 0)
        // Pulling the stick back (axis 1 = +1) is nose-up, matching S on the keyboard.
        gpPitch += dead(pad.axes[1] ?? 0)
        gpYaw += dead(pad.axes[2] ?? 0)
        // Some pads expose the right stick or triggers; triggers increase/decrease throttle
        const rt = pad.buttons[7]?.value ?? 0
        const lt = pad.buttons[6]?.value ?? 0
        gpThrottleDelta += rt * 0.65 - lt * 0.65
        const a = pad.buttons[0]?.pressed ?? false
        gpBrake = a
        const pressed = pad.buttons.map((b) => b.pressed)
        const edge = (i: number) => pressed[i] && !this.prevButtons[i]
        if (edge(3)) this.callbacks.onAction('gear')
        if (edge(2)) this.callbacks.onAction('flapsDown')
        if (edge(4)) this.callbacks.onAction('flapsUp')
        if (edge(1)) this.callbacks.onAction('airbrake')
        if (edge(8)) this.callbacks.onAction('camera')
        if (edge(9)) this.callbacks.onAction('pause')
        this.prevButtons = pressed
      }
    } catch {
      this.hasGamepad = false
    }

    const sens = this.settings.sensitivity
    this.targetPitch = Math.max(-1, Math.min(1, p + gpPitch + this.virtualPitch)) * sens
    this.targetRoll = Math.max(-1, Math.min(1, r + gpRoll + this.virtualRoll)) * sens
    this.targetYaw = Math.max(-1, Math.min(1, y + gpYaw + this.virtualYaw)) * sens

    const move = (current: number, target: number) => {
      const t = Math.max(-1, Math.min(1, target))
      const rate = Math.abs(t) > Math.abs(current) && Math.sign(t) === Math.sign(current) ? AXIS_RESPONSE : AXIS_RESPONSE * 1.35
      const delta = t - current
      const maxStep = rate * dt
      return current + Math.max(-maxStep, Math.min(maxStep, delta))
    }
    this.pitch = move(this.pitch, this.targetPitch)
    this.roll = move(this.roll, this.targetRoll)
    this.yaw = move(this.yaw, this.targetYaw)
    this.throttle = Math.max(0, Math.min(1, this.throttle + gpThrottleDelta * dt))
    this.brake = this.brake || gpBrake
    // Speedbrake is a latched toggle handled in the simulator (B key / pad button).
    this.airbrake = 0
  }

  /** Axis values after inversion, ready for the flight model. */
  getAxes(): { pitch: number; roll: number; yaw: number } {
    const s = this.settings
    return {
      pitch: Math.max(-1, Math.min(1, this.pitch * (s.invertPitch ? -1 : 1))),
      roll: Math.max(-1, Math.min(1, this.roll * (s.invertRoll ? -1 : 1))),
      yaw: Math.max(-1, Math.min(1, this.yaw * (s.invertYaw ? -1 : 1))),
    }
  }

  consumeMouse() {
    const out = { dx: this.dragDX, dy: this.dragDY, wheel: this.wheel, doubleClick: this.doubleClick }
    this.dragDX = 0
    this.dragDY = 0
    this.wheel = 0
    this.doubleClick = false
    return out
  }

  get gamepadConnected() {
    return this.hasGamepad
  }
}

export function makeEnvironment(wind: { x: number; y: number; z: number }): Pick<FlightEnvironment, 'wind'> {
  return { wind: { ...wind } as unknown as FlightEnvironment['wind'] }
}
