import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BackSide,
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SpotLight,
  Vector3,
  WebGLRenderer,
} from 'three'
import { getAircraft, type AircraftId } from '../data/aircraft'
import { buildAircraft } from '../models'
import type { AircraftModel } from '../models/types'
import { mulberry32 } from '../world/noise'

interface ShowMetrics {
  dist: number
  camY: number
  lookY: number
}

const METRICS: Record<AircraftId, ShowMetrics> = {
  c172: { dist: 13.2, camY: 2.6, lookY: 1.25 },
  b737: { dist: 64, camY: 13.5, lookY: 6.0 },
  f16: { dist: 18.5, camY: 3.8, lookY: 1.55 },
}

const PAD_RADIUS = 20

function makePadTexture(): CanvasTexture {
  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rand = mulberry32(77)
  const c = size / 2
  // Tarmac base with radial vignette
  const g = ctx.createRadialGradient(c, c, 40, c, c, c)
  g.addColorStop(0, '#19283a')
  g.addColorStop(0.65, '#101d2d')
  g.addColorStop(1, '#0a1320')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 20000; i++) {
    const v = 26 + Math.floor(rand() * 44)
    ctx.fillStyle = `rgba(${v}, ${v + 8}, ${v + 18}, ${0.16 + rand() * 0.32})`
    const s = 1 + rand() * 2
    ctx.fillRect(rand() * size, rand() * size, s, s)
  }
  // Large faint stencilled brand on the pad
  ctx.save()
  ctx.translate(c, c + 24)
  ctx.font = '800 170px "Rajdhani", "Arial Narrow", Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(217, 167, 102, 0.16)'
  ctx.fillText('SKYFORGE', 0, 0)
  ctx.restore()
  // Outer amber ring
  ctx.strokeStyle = 'rgba(217, 167, 102, 0.72)'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.arc(c, c, c * 0.9, 0, Math.PI * 2)
  ctx.stroke()
  // Inner thin ring
  ctx.strokeStyle = 'rgba(73, 197, 232, 0.3)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(c, c, c * 0.78, 0, Math.PI * 2)
  ctx.stroke()
  // Heading ticks
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2
    const major = i % 6 === 0
    const r0 = c * (major ? 0.79 : 0.82)
    const r1 = c * 0.9
    ctx.strokeStyle = major ? 'rgba(226, 235, 244, 0.62)' : 'rgba(226, 235, 244, 0.2)'
    ctx.lineWidth = major ? 4 : 2
    ctx.beginPath()
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0)
    ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1)
    ctx.stroke()
  }
  // Cross hairs
  ctx.strokeStyle = 'rgba(226, 235, 244, 0.09)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(c * 0.1, c)
  ctx.lineTo(c * 1.9, c)
  ctx.moveTo(c, c * 0.1)
  ctx.lineTo(c, c * 1.9)
  ctx.stroke()
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function makeGlowTexture(inner: string, outer: string): CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, inner)
  g.addColorStop(0.35, outer)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`
const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uBottom;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uTop, pow(smoothstep(-0.02, 0.62, h), 0.72));
  col = mix(col, uBottom, smoothstep(0.0, -0.3, h));
  vec3 sun = normalize(uSunDir);
  float sd = max(dot(d, sun), 0.0);
  float haze = exp(-abs(h - 0.015) * 9.0);
  // low warm sun glow hugging the horizon, kept local to the sun side
  col += uSunColor * (pow(sd, 5.0) * 0.34 + pow(sd, 26.0) * 0.3) * (0.3 + 0.7 * haze);
  col += uHorizon * haze * 0.16;
  // first stars in the darker upper sky
  vec2 sph = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0)));
  vec2 cell = floor(sph * 150.0);
  vec2 f = fract(sph * 150.0) - 0.5;
  float star = step(0.993, hash21(cell)) * smoothstep(0.32, 0.02, length(f));
  col += vec3(0.72, 0.84, 1.0) * star * smoothstep(0.16, 0.5, h) * 0.5;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/**
 * Real-time 3D turntable for the home and hangar screens.
 * Renders an original aircraft model on a dusk-lit apron pad with full PBR lighting.
 */
export class Showroom {
  private canvas: HTMLCanvasElement
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera: PerspectiveCamera
  private turntable = new Group()
  private model: AircraftModel | null = null
  private aircraftId: AircraftId
  private metrics: ShowMetrics
  private modelRadius = 6
  private modelCenterY = 1.2
  private raf = 0
  private disposed = false
  private lastTime = 0
  private resizeObs: ResizeObserver | null = null

  private spin = 0.6
  private spinVel = 0
  private autoRotate = true
  private dragging = false
  private lastPointerX = 0
  private pointerId: number | null = null
  private lastInteraction = -10
  private clock = 0
  private dust: Points | null = null
  private dustBase: Float32Array | null = null

  // lights
  private keyLight: DirectionalLight
  private rimLight: DirectionalLight
  private fillLight: SpotLight
  private hemi: HemisphereLight

  constructor(canvas: HTMLCanvasElement, aircraftId: AircraftId, opts: { autoRotate?: boolean } = {}) {
    this.canvas = canvas
    this.aircraftId = aircraftId
    this.autoRotate = opts.autoRotate ?? true
    this.metrics = METRICS[aircraftId]

    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.0
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap

    this.scene.fog = new FogExp2('#132235', 0.0085)

    this.camera = new PerspectiveCamera(30, 1, 0.1, 900)
    this.scene.add(this.turntable)

    /* ------------------------- Backdrop sky ------------------------- */
    const skyMat = new ShaderMaterial({
      uniforms: {
        uTop: { value: new Color('#071426') },
        uHorizon: { value: new Color('#3a638c') },
        uBottom: { value: new Color('#050a12') },
        uSunColor: { value: new Color('#ffb266') },
        uSunDir: { value: new Vector3(-0.62, 0.055, 0.62).normalize() },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: BackSide,
      depthWrite: false,
      fog: false,
    })
    const sky = new Mesh(new SphereGeometry(420, 40, 24), skyMat)
    sky.renderOrder = -10
    this.scene.add(sky)

    // Sun glow billboard low on the horizon
    const glowTex = makeGlowTexture('rgba(255,212,160,0.5)', 'rgba(232,140,74,0.14)')
    const glow = new Mesh(
      new PlaneGeometry(170, 170),
      new MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, toneMapped: false }),
    )
    glow.position.set(-165, 14, 226)
    glow.lookAt(0, 8, 0)
    glow.renderOrder = -9
    this.scene.add(glow)

    /* ------------------------- Ground & pad ------------------------- */
    const groundMat = new MeshStandardMaterial({ color: '#0b1624', roughness: 0.85, metalness: 0.1 })
    const ground = new Mesh(new CircleGeometry(400, 48), groundMat)
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.35
    this.scene.add(ground)

    const padTex = makePadTexture()
    const padTopMat = new MeshStandardMaterial({ map: padTex, roughness: 0.48, metalness: 0.2, color: '#aebccb' })
    const padTop = new Mesh(new CircleGeometry(PAD_RADIUS, 96), padTopMat)
    padTop.rotation.x = -Math.PI / 2
    padTop.position.y = 0.04
    padTop.receiveShadow = true
    this.turntable.add(padTop)

    const padSide = new Mesh(
      new CylinderGeometry(PAD_RADIUS + 0.15, PAD_RADIUS + 1.0, 0.6, 96, 1, true),
      new MeshStandardMaterial({ color: '#0d1826', roughness: 0.72, metalness: 0.25 }),
    )
    padSide.position.y = -0.3
    this.turntable.add(padSide)

    // Thin luminous rim
    const rim = new Mesh(
      new CylinderGeometry(PAD_RADIUS + 0.18, PAD_RADIUS + 0.18, 0.05, 96, 1, true),
      new MeshBasicMaterial({ color: '#d9a766', toneMapped: false }),
    )
    rim.position.y = 0.045
    this.turntable.add(rim)

    // Perimeter lights (warm markers)
    const lightGeo = new SphereGeometry(0.09, 8, 6)
    const lightMat = new MeshBasicMaterial({ color: '#e8c08a', toneMapped: false })
    const count = 48
    const markers = new InstancedMesh(lightGeo, lightMat, count)
    const m4 = new Matrix4()
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2
      m4.makeTranslation(Math.cos(a) * (PAD_RADIUS + 0.42), 0.1, Math.sin(a) * (PAD_RADIUS + 0.42))
      markers.setMatrixAt(i, m4)
    }
    this.turntable.add(markers)

    /* ------------------------- Lights ------------------------- */
    this.hemi = new HemisphereLight('#5f7fa8', '#1b2430', 0.78)
    this.scene.add(this.hemi)

    this.keyLight = new DirectionalLight('#ffd6ad', 3.0)
    this.keyLight.position.set(11, 13, -14)
    this.keyLight.castShadow = true
    this.keyLight.shadow.mapSize.set(2048, 2048)
    this.keyLight.shadow.camera.left = -18
    this.keyLight.shadow.camera.right = 18
    this.keyLight.shadow.camera.top = 18
    this.keyLight.shadow.camera.bottom = -18
    this.keyLight.shadow.camera.near = 1
    this.keyLight.shadow.camera.far = 80
    this.keyLight.shadow.bias = -0.0004
    this.keyLight.shadow.normalBias = 0.05
    this.keyLight.shadow.radius = 3
    this.scene.add(this.keyLight, this.keyLight.target)

    this.rimLight = new DirectionalLight('#6ea6e0', 2.3)
    this.rimLight.position.set(-16, 7, 15)
    this.scene.add(this.rimLight)

    this.fillLight = new SpotLight('#6aa7de', 600, 70, 0.55, 0.9, 1.5)
    this.fillLight.position.set(-14, 4, -16)
    this.fillLight.target.position.set(0, 2, 0)
    this.scene.add(this.fillLight, this.fillLight.target)

    /* ------------------------- Dust motes ------------------------- */
    const dustCount = 170
    const rand = mulberry32(21)
    const dpos = new Float32Array(dustCount * 3)
    const base = new Float32Array(dustCount * 3)
    for (let i = 0; i < dustCount; i++) {
      const a = rand() * Math.PI * 2
      const r = 3 + rand() * 20
      const y = 0.4 + rand() * 9
      dpos[i * 3] = Math.cos(a) * r
      dpos[i * 3 + 1] = y
      dpos[i * 3 + 2] = Math.sin(a) * r
      base[i * 3] = rand() * Math.PI * 2
      base[i * 3 + 1] = y
      base[i * 3 + 2] = 0.3 + rand() * 0.9
    }
    const dgeo = new BufferGeometry()
    dgeo.setAttribute('position', new BufferAttribute(dpos, 3))
    this.dustBase = base
    this.dust = new Points(
      dgeo,
      new PointsMaterial({
        color: '#bfd6ec',
        size: 0.075,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        blending: AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    )
    this.scene.add(this.dust)

    // Events
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerup', this.onPointerUp)
    canvas.addEventListener('pointercancel', this.onPointerUp)
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(() => this.resize())
      this.resizeObs.observe(canvas)
    }
    window.addEventListener('resize', this.resize)

    this.setAircraft(aircraftId)
    this.resize()
    this.lastTime = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  setAircraft(id: AircraftId) {
    if (this.model) {
      this.turntable.remove(this.model.group)
      this.model.dispose()
      this.model = null
    }
    this.aircraftId = id
    this.metrics = METRICS[id]
    const spec = getAircraft(id)
    const model = buildAircraft(id)
    model.group.position.set(0, 0.04 + spec.gearHeight, 0)
    model.setCockpitMode(false)
    model.update(
      {
        aileron: 0,
        elevator: 0,
        rudder: 0,
        flap: 0,
        gear: 1,
        propAngle: 0.6,
        throttle: 0,
        afterburner: 0,
        airbrakeVisual: 0,
        brake: false,
        time: 0,
      },
      0,
    )
    this.turntable.add(model.group)
    this.model = model
    const box = new Box3().setFromObject(model.group)
    const size = box.getSize(new Vector3())
    this.modelRadius = Math.max(2, size.length() / 2)
    this.modelCenterY = (box.min.y + box.max.y) / 2
    // Adapt light rig to aircraft size
    const s = id === 'b737' ? 3.4 : id === 'f16' ? 1.25 : 1
    this.keyLight.shadow.camera.left = -18 * s
    this.keyLight.shadow.camera.right = 18 * s
    this.keyLight.shadow.camera.top = 18 * s
    this.keyLight.shadow.camera.bottom = -18 * s
    this.keyLight.shadow.camera.far = 80 + s * 40
    this.keyLight.shadow.normalBias = 0.05 * s
    this.keyLight.shadow.bias = -0.0004
    this.keyLight.shadow.camera.updateProjectionMatrix()
    this.keyLight.position.set(11 * s, 13 * Math.sqrt(s), -14 * s)
    this.rimLight.position.set(-16 * s, 7 * Math.sqrt(s), 15 * s)
    this.fillLight.position.set(-14 * s, 4 * Math.sqrt(s), -16 * s)
    this.fillLight.distance = 70 * s
    this.fillLight.intensity = 600 * s * s
    this.keyLight.target.position.set(0, this.metrics.lookY, 0)
    this.keyLight.target.updateMatrixWorld()
    // adjust dust scale
    if (this.dust) {
      this.dust.scale.setScalar(Math.min(2.6, s))
      const mat = this.dust.material as PointsMaterial
      mat.size = 0.075 * Math.sqrt(s)
    }
    this.spinVel = 0.25
    this.resize()
  }

  private onPointerDown = (e: PointerEvent) => {
    this.dragging = true
    this.pointerId = e.pointerId
    this.lastPointerX = e.clientX
    try {
      this.canvas.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }
  private onPointerMove = (e: PointerEvent) => {
    if (!this.dragging || e.pointerId !== this.pointerId) return
    const dx = e.clientX - this.lastPointerX
    this.lastPointerX = e.clientX
    this.spinVel = dx * 0.012
    this.spin += dx * 0.006
    this.lastInteraction = this.clock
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
  private resize = () => {
    if (this.disposed) return
    const w = this.canvas.clientWidth || 1
    const h = this.canvas.clientHeight || 1
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    this.renderer.setSize(w, h, false)
    const aspect = w / h
    this.camera.aspect = aspect
    const m = this.metrics
    const vfov = (this.camera.fov * Math.PI) / 180
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect)
    const half = Math.min(vfov, hfov) / 2
    const fitDist = (this.modelRadius / Math.sin(half)) * 0.92
    const dist = Math.max(fitDist, m.dist * 1.08)
    const side = this.aircraftId === 'b737' ? 0.62 : 0.66
    this.camera.position.set(dist * side, m.camY * (aspect < 1 ? 1.12 : 1), -dist * 0.82)
    this.camera.lookAt(0, this.modelCenterY + (aspect < 0.9 ? 0.2 : 0), 0)
    this.camera.updateProjectionMatrix()
  }

  private frame = (now: number) => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.frame)
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000))
    this.lastTime = now
    this.clock += dt

    // Turntable inertia
    if (!this.dragging) {
      this.spinVel *= Math.exp(-dt * 1.8)
      if (this.autoRotate && this.clock - this.lastInteraction > 2.2) {
        this.spinVel += (0.09 - this.spinVel) * Math.min(1, dt * 1.2)
      }
    }
    this.spin += this.spinVel * dt
    this.turntable.rotation.y = this.spin

    // Idle prop / fan rotation
    if (this.model) {
      this.model.update(
        {
          aileron: 0,
          elevator: 0,
          rudder: 0,
          flap: 0,
          gear: 1,
          propAngle: this.clock * 0.9,
          throttle: 0,
          afterburner: 0,
          airbrakeVisual: 0,
          brake: false,
          time: this.clock,
        },
        dt,
      )
    }

    // Dust drift
    if (this.dust && this.dustBase) {
      const pos = this.dust.geometry.getAttribute('position') as BufferAttribute
      const arr = pos.array as Float32Array
      const base = this.dustBase
      for (let i = 0; i < base.length; i += 3) {
        const phase = base[i]
        arr[i] = Math.cos(phase) * (3 + ((i / 3) % 17)) + Math.sin(this.clock * 0.17 + phase) * 1.4
        arr[i + 1] = base[i + 1] + Math.sin(this.clock * 0.3 + phase * 2.0) * 0.7
        arr[i + 2] = Math.sin(phase) * (3 + ((i / 3) % 19)) + Math.cos(this.clock * 0.13 + phase) * 1.4
      }
      pos.needsUpdate = true
    }

    // Subtle breathing of the key light for life
    this.keyLight.intensity = 3.0 + Math.sin(this.clock * 0.4) * 0.06

    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.resizeObs?.disconnect()
    window.removeEventListener('resize', this.resize)
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerup', this.onPointerUp)
    this.canvas.removeEventListener('pointercancel', this.onPointerUp)
    this.model?.dispose()
    this.scene.traverse((o) => {
      const m = o as Mesh
      m.geometry?.dispose()
      const mat = m.material as MeshStandardMaterial | MeshBasicMaterial | ShaderMaterial | undefined
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
      else mat?.dispose()
    })
    this.renderer.dispose()
  }
}
