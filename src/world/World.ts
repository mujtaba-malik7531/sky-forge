import {
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three'
import { Sky } from 'three/addons/objects/Sky.js'
import { getAirport, type AirportId, type AirportSpec } from '../data/airports'
import { getWeather, type WeatherId, type WeatherPreset } from '../data/weather'
import { buildAirport, type AirportBuild } from './airport'
import { Terrain } from './terrain'
import { lerp, mulberry32, smoothstep } from './noise'
import { Noise2D } from './noise'

export type QualityLevel = 'low' | 'medium' | 'high' | 'very-high' | 'ultra'
export const QUALITY_ORDER: QualityLevel[] = ['low', 'medium', 'high', 'very-high', 'ultra']

export interface QualityPreset {
  label: string
  description: string
  terrainSegments: number
  chunksRadius: number
  treeCount: number
  cloudCount: number
  cloudResolution: number
  rainCount: number
  stars: boolean
  shadows: boolean
  shadowMapSize: number
  dprCap: number
  antialias: boolean
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  low: {
    label: 'Low',
    description: 'Integrated GPUs · lightest load',
    terrainSegments: 16,
    chunksRadius: 2,
    treeCount: 700,
    cloudCount: 18,
    cloudResolution: 96,
    rainCount: 600,
    stars: false,
    shadows: false,
    shadowMapSize: 1024,
    dprCap: 1.0,
    antialias: false,
  },
  medium: {
    label: 'Medium',
    description: 'Laptops · balanced fidelity',
    terrainSegments: 22,
    chunksRadius: 3,
    treeCount: 1800,
    cloudCount: 32,
    cloudResolution: 128,
    rainCount: 1200,
    stars: true,
    shadows: true,
    shadowMapSize: 1024,
    dprCap: 1.25,
    antialias: true,
  },
  high: {
    label: 'High',
    description: 'Discrete GPUs · detailed scenery',
    terrainSegments: 28,
    chunksRadius: 4,
    treeCount: 3000,
    cloudCount: 48,
    cloudResolution: 160,
    rainCount: 1800,
    stars: true,
    shadows: true,
    shadowMapSize: 1536,
    dprCap: 1.5,
    antialias: true,
  },
  'very-high': {
    label: 'Very High',
    description: 'Fast discrete GPUs · dense detail',
    terrainSegments: 32,
    chunksRadius: 4,
    treeCount: 4200,
    cloudCount: 64,
    cloudResolution: 192,
    rainCount: 2400,
    stars: true,
    shadows: true,
    shadowMapSize: 2048,
    dprCap: 2.0,
    antialias: true,
  },
  ultra: {
    label: 'Ultra',
    description: 'Enthusiast GPUs · maximum draw distance',
    terrainSegments: 40,
    chunksRadius: 5,
    treeCount: 6000,
    cloudCount: 84,
    cloudResolution: 256,
    rainCount: 3200,
    stars: true,
    shadows: true,
    shadowMapSize: 4096,
    dprCap: 2.0,
    antialias: true,
  },
}

export interface WorldConfig {
  airportId: AirportId
  weatherId: WeatherId
  hour: number
  quality: QualityLevel
}

export interface EnvironmentState {
  skyColor: Color
  sunDirection: Vector3
  isNight: boolean
  exposure: number
  sunElevation: number
}

const CHUNK_SIZE = 3000

/** Shared colour constants: the per-frame environment update must not allocate. */
const C_DAY_HORIZON = new Color('#b4cfe4')
const C_NIGHT_HORIZON = new Color('#0a1322')
const C_SUNSET = new Color('#e39a62')
const C_STORM_GREY = new Color('#6c7782')
const C_STORM_DARK = new Color('#3f4751')
const C_FOG_GREY = new Color('#c2c9cc')
const C_PARTLY_BLUE = new Color('#a9c6de')
const C_SUN_WARM = new Color('#ffc184')
const C_MOON_SUN = new Color('#93a9d8')
const C_HEMI_DAY = new Color('#bfd8f0')
const C_CLOUD_NIGHT = new Color('#7f8b98')
const C_CLOUD_DAY = new Color('#f6f7f8')
const C_CLOUD_SUNSET = new Color('#f3b48a')
const C_DAY_SUN = new Color('#fff4e2')

/** Approximate solar position (good enough for a convincing day/night cycle). */
export function sunDirectionAt(hour: number, out = new Vector3()): Vector3 {
  const theta = ((hour - 6) / 12) * Math.PI
  const elevation = Math.sin(theta) * (62 * Math.PI) / 180
  const azimuth = ((90 + (theta / Math.PI) * 180) * Math.PI) / 180
  const ce = Math.cos(elevation)
  return out.set(Math.sin(azimuth) * ce, Math.sin(elevation), -Math.cos(azimuth) * ce).normalize()
}

function makeCloudTexture(size: number, seed: number): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rand = mulberry32(seed)
  ctx.clearRect(0, 0, size, size)
  // Build a puffy cloud silhouette from overlapping radial blobs (kept inside the canvas)
  for (let i = 0; i < 30; i++) {
    const bx = size * (0.24 + rand() * 0.52)
    const by = size * (0.44 + (rand() - 0.5) * 0.2) - Math.sin((bx / size) * Math.PI) * size * 0.1
    const br = size * (0.08 + rand() * 0.1)
    const grad = ctx.createRadialGradient(bx, by, br * 0.1, bx, by, br)
    grad.addColorStop(0, 'rgba(255,255,255,0.66)')
    grad.addColorStop(0.55, 'rgba(255,255,255,0.34)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(bx, by, br, 0, Math.PI * 2)
    ctx.fill()
  }
  // Radial mask so every sprite fades to fully transparent before the quad edge
  const mask = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.26, size * 0.5, size * 0.5, size * 0.5)
  mask.addColorStop(0, 'rgba(0,0,0,1)')
  mask.addColorStop(0.62, 'rgba(0,0,0,0.9)')
  mask.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.globalCompositeOperation = 'destination-in'
  ctx.fillStyle = mask
  ctx.fillRect(0, 0, size, size)
  // Soft, flat base
  const fade = ctx.createLinearGradient(0, size * 0.62, 0, size * 0.94)
  fade.addColorStop(0, 'rgba(0,0,0,0)')
  fade.addColorStop(1, 'rgba(0,0,0,0.5)')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, size, size)
  ctx.globalCompositeOperation = 'source-over'
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

function makeRainTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 8
  canvas.height = 48
  const ctx = canvas.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, 48)
  g.addColorStop(0, 'rgba(255,255,255,0)')
  g.addColorStop(0.5, 'rgba(220,235,255,0.9)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(2.5, 0, 3, 48)
  return new CanvasTexture(canvas)
}

function makeGlowTexture(): CanvasTexture {
  const size = 64
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.22, 'rgba(255,255,255,0.72)')
  grad.addColorStop(0.55, 'rgba(255,255,255,0.16)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  return tex
}

function makeRoadGeometry(points: Vector3[], width: number): BufferGeometry {
  const positions: number[] = []
  const indices: number[] = []
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    const prev = points[Math.max(0, i - 1)]
    const next = points[Math.min(points.length - 1, i + 1)]
    const tx = next.x - prev.x
    const tz = next.z - prev.z
    const tl = Math.hypot(tx, tz) || 1
    const nx = -tz / tl
    const nz = tx / tl
    positions.push(p.x + nx * width * 0.5, p.y, p.z + nz * width * 0.5)
    positions.push(p.x - nx * width * 0.5, p.y, p.z - nz * width * 0.5)
    if (i < points.length - 1) {
      const a = i * 2
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

const CLOUD_VERT = /* glsl */ `
  attribute vec3 iCenter;
  attribute vec2 iSize;
  attribute float iAngle;
  varying vec2 vUv;
  varying float vFogDepth;
  void main() {
    vUv = uv;
    float c = cos(iAngle);
    float s = sin(iAngle);
    vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * iSize;
    vec4 mv = modelViewMatrix * vec4(iCenter, 1.0);
    mv.xy += p;
    vFogDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`
const CLOUD_FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform vec3 fogColor;
  uniform float fogDensity;
  varying vec2 vUv;
  varying float vFogDepth;
  void main() {
    vec4 tex = texture2D(map, vUv);
    float a = tex.a * uOpacity;
    if (a < 0.004) discard;
    float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    vec3 col = mix(uColor * tex.rgb, fogColor, clamp(fogFactor, 0.0, 1.0));
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export class World {
  scene: Scene
  renderer: WebGLRenderer
  airport: AirportSpec
  weather: WeatherPreset
  terrain: Terrain
  preset: QualityPreset
  quality: QualityLevel
  airportBuild!: AirportBuild

  sky: Sky
  sun: DirectionalLight
  hemi: HemisphereLight
  ambient: AmbientLight
  water: Mesh
  birdCount?: never
  cloudCount = 0
  cloudMat: ShaderMaterial | null = null
  cloudGroup = new Group()
  /** Number of terrain meshes (merged quadrant chunks) currently in the scene. */
  terrainChunkCount = 0
  /** Trees actually placed after density/slope filtering. */
  placedTrees = 0
  rain: Points | null = null
  rainPositions: Float32Array | null = null
  lightningLight: PointLight | null = null
  lightningTimer = 4
  lightningLevel = 0
  stars: Points | null = null
  moon: Mesh
  private terrainGroup = new Group()
  private treeGroup = new Group()
  private staticGroup = new Group()
  private cloudTexture: CanvasTexture
  private noise: Noise2D
  exposure = 0.62
  state: EnvironmentState = {
    skyColor: new Color('#9db8cc'),
    sunDirection: new Vector3(0, 1, 0),
    isNight: false,
    exposure: 0.62,
    sunElevation: 1,
  }
  private cloudGeo: InstancedBufferGeometry | null = null
  private tmpColor = new Color()
  private tmpColor2 = new Color()
  private tmpDir = new Vector3()
  private tmpSunDir = new Vector3()
  private tmpMoonDir = new Vector3()
  private tmpFocus = new Vector3()
  private skyTintColor: Color
  private waterBaseColor: Color
  private groundTintColor: Color
  // Night settlement / road lighting (one additive Points draw call).
  private cityLights: Points | null = null
  private cityLightMat: PointsMaterial | null = null
  private cityLightTexture: CanvasTexture | null = null
  private houseBodyMat: MeshStandardMaterial | null = null
  private settlementLights: { x: number; y: number; z: number; r: number; g: number; b: number }[] = []
  private townSeeds: { x: number; z: number }[] = []

  constructor(scene: Scene, renderer: WebGLRenderer, config: WorldConfig) {
    this.scene = scene
    this.renderer = renderer
    this.airport = getAirport(config.airportId)
    this.weather = getWeather(config.weatherId)
    this.quality = config.quality
    this.preset = QUALITY_PRESETS[config.quality]
    this.terrain = new Terrain(this.airport)
    this.noise = new Noise2D(this.airport.seed + 991)
    this.cloudTexture = makeCloudTexture(this.preset.cloudResolution, this.airport.seed + 5)
    this.skyTintColor = new Color(this.airport.skyTint)
    this.waterBaseColor = new Color(this.airport.waterColor)
    this.groundTintColor = new Color(this.airport.groundTint)

    scene.fog = new FogExp2('#a9bfd0', this.weather.fogDensity)

    /* ---------------- Sky ---------------- */
    this.sky = new Sky()
    this.sky.scale.setScalar(25000)
    const skyMat = this.sky.material as ShaderMaterial
    skyMat.uniforms.rayleigh.value = 1.4
    skyMat.uniforms.mieCoefficient.value = 0.006 * (3.2 / 2)
    skyMat.uniforms.mieDirectionalG.value = 0.82
    scene.add(this.sky)

    /* ---------------- Lights ---------------- */
    this.sun = new DirectionalLight('#fff5e6', 3)
    this.sun.castShadow = this.preset.shadows
    if (this.preset.shadows) {
      this.sun.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize)
      const cam = this.sun.shadow.camera
      cam.left = -130
      cam.right = 130
      cam.top = 130
      cam.bottom = -130
      cam.near = 10
      cam.far = 900
      this.sun.shadow.bias = -0.0003
      this.sun.shadow.normalBias = 0.9
      cam.updateProjectionMatrix()
    }
    scene.add(this.sun)
    scene.add(this.sun.target)
    this.hemi = new HemisphereLight('#bcd4ea', '#4d4a3c', 0.9)
    scene.add(this.hemi)
    this.ambient = new AmbientLight('#ffffff', 0.12)
    scene.add(this.ambient)

    /* ---------------- Stars & moon ---------------- */
    if (this.preset.stars) {
      const count = 900
      const pos = new Float32Array(count * 3)
      const rand = mulberry32(this.airport.seed + 1234)
      for (let i = 0; i < count; i++) {
        const az = rand() * Math.PI * 2
        const el = Math.asin(rand() * 0.98 + 0.02)
        const r = 18500
        pos[i * 3] = Math.cos(el) * Math.sin(az) * r
        pos[i * 3 + 1] = Math.sin(el) * r
        pos[i * 3 + 2] = -Math.cos(el) * Math.cos(az) * r
      }
      const geo = new BufferGeometry()
      geo.setAttribute('position', new BufferAttribute(pos, 3))
      const mat = new PointsMaterial({
        color: '#d7e1ff',
        size: 46,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      })
      this.stars = new Points(geo, mat)
      this.stars.frustumCulled = false
      scene.add(this.stars)
    }
    this.moon = new Mesh(
      new SphereGeometry(170, 20, 14),
      new MeshBasicMaterial({ color: '#e9eef8', transparent: true, opacity: 0, fog: false, toneMapped: false }),
    )
    scene.add(this.moon)

    /* ---------------- Terrain ---------------- */
    this.buildTerrain()
    scene.add(this.terrainGroup)

    /* ---------------- Water ---------------- */
    const waterGeo = new PlaneGeometry(44000, 44000)
    waterGeo.rotateX(-Math.PI / 2)
    this.water = new Mesh(
      waterGeo,
      new MeshStandardMaterial({
        color: this.airport.waterColor,
        roughness: 0.14,
        metalness: 0.32,
        transparent: true,
        opacity: 0.9,
      }),
    )
    this.water.position.y = this.airport.seaLevel
    this.water.renderOrder = -1
    scene.add(this.water)

    /* ---------------- Trees ---------------- */
    this.buildTrees()
    scene.add(this.treeGroup)

    /* ---------------- Airport ---------------- */
    this.airportBuild = buildAirport(null, this.airport, this.terrain, this.quality === 'low' ? 0.4 : 1)
    scene.add(this.airportBuild.group)

    /* ---------------- Roads & settlements ---------------- */
    this.buildStatic()
    this.buildSettlementLights()
    scene.add(this.staticGroup)

    /* ---------------- Clouds ---------------- */
    this.buildClouds()
    scene.add(this.cloudGroup)

    /* ---------------- Rain ---------------- */
    if (this.weather.rain > 0 && this.preset.rainCount > 0) {
      this.buildRain()
    }

    /* ---------------- Lightning ---------------- */
    if (this.weather.lightning > 0) {
      this.lightningLight = new PointLight('#e7efff', 0, 5000, 1.6)
      scene.add(this.lightningLight)
    }
  }

  /* ------------------------------------------------------------------ */
  /* Terrain chunks                                                      */
  /* ------------------------------------------------------------------ */
  private buildTerrain() {
    const seg = this.preset.terrainSegments
    const R = this.preset.chunksRadius
    const mat = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
    })
    const color = new Color()
    const n = seg + 1
    // Merge the chunk grid into four quadrant meshes: 4 draw calls and 4
    // geometries instead of 25..81, while each quadrant still frustum-culls.
    const quads = [
      { pos: [] as number[], col: [] as number[], idx: [] as number[] },
      { pos: [] as number[], col: [] as number[], idx: [] as number[] },
      { pos: [] as number[], col: [] as number[], idx: [] as number[] },
      { pos: [] as number[], col: [] as number[], idx: [] as number[] },
    ]
    const positions: number[] = []
    const colors: number[] = []
    const h = new Float32Array(n * n)
    const chunkIdx: number[] = new Array(seg * seg * 6)
    for (let cz = -R; cz <= R; cz++) {
      for (let cx = -R; cx <= R; cx++) {
        const quad = quads[(cx >= 0 ? 1 : 0) + (cz >= 0 ? 2 : 0)]
        const baseVertex = quad.pos.length / 3
        const ox = cx * CHUNK_SIZE - CHUNK_SIZE / 2
        const oz = cz * CHUNK_SIZE - CHUNK_SIZE / 2
        positions.length = 0
        colors.length = 0
        for (let j = 0; j < n; j++) {
          for (let i = 0; i < n; i++) {
            const x = ox + (i / seg) * CHUNK_SIZE
            const z = oz + (j / seg) * CHUNK_SIZE
            const y = this.terrain.height(x, z)
            h[j * n + i] = y
            positions.push(x, y, z)
          }
        }
        for (let j = 0; j < n; j++) {
          for (let i = 0; i < n; i++) {
            const idx = j * n + i
            const x = positions[idx * 3]
            const z = positions[idx * 3 + 2]
            const y = h[idx]
            const il = Math.max(0, i - 1)
            const ir = Math.min(seg, i + 1)
            const jd = Math.max(0, j - 1)
            const ju = Math.min(seg, j + 1)
            const dx = (h[j * n + ir] - h[j * n + il]) / (((ir - il) / seg) * CHUNK_SIZE || 1)
            const dz = (h[ju * n + i] - h[jd * n + i]) / (((ju - jd) / seg) * CHUNK_SIZE || 1)
            const slope = Math.hypot(dx, dz)
            this.terrain.vertexColor(x, z, y, slope, color)
            colors.push(color.r, color.g, color.b)
          }
        }
        for (let i = 0; i < positions.length; i++) quad.pos.push(positions[i])
        for (let i = 0; i < colors.length; i++) quad.col.push(colors[i])
        let k = 0
        for (let j = 0; j < seg; j++) {
          for (let i = 0; i < seg; i++) {
            const a = baseVertex + j * n + i
            const b = a + 1
            const c = a + n
            const d = c + 1
            chunkIdx[k++] = a
            chunkIdx[k++] = c
            chunkIdx[k++] = b
            chunkIdx[k++] = b
            chunkIdx[k++] = c
            chunkIdx[k++] = d
          }
        }
        for (let i = 0; i < k; i++) quad.idx.push(chunkIdx[i])
      }
    }
    for (const q of quads) {
      if (q.pos.length === 0) continue
      const geo = new BufferGeometry()
      geo.setAttribute('position', new BufferAttribute(new Float32Array(q.pos), 3))
      geo.setAttribute('color', new BufferAttribute(new Float32Array(q.col), 3))
      geo.setIndex(q.idx)
      geo.computeVertexNormals()
      geo.computeBoundingSphere()
      const mesh = new Mesh(geo, mat)
      mesh.receiveShadow = true
      mesh.frustumCulled = true
      this.terrainGroup.add(mesh)
      this.terrainChunkCount++
    }
  }

  /* ------------------------------------------------------------------ */
  /* Trees                                                               */
  /* ------------------------------------------------------------------ */
  private buildTrees() {
    const count = this.preset.treeCount
    const rand = mulberry32(this.airport.seed + 808)
    const trunkGeo = new CylinderGeometry(0.22, 0.42, 3.6, 6)
    trunkGeo.translate(0, 1.8, 0)
    const foliageGeo = new ConeGeometry(2.7, 8.2, 7)
    foliageGeo.translate(0, 7.2, 0)
    const foliageGeo2 = new ConeGeometry(1.9, 5.0, 7)
    foliageGeo2.translate(0, 11.2, 0)
    const mergedFoliage = mergeTwo(foliageGeo, foliageGeo2)
    const trunkMat = new MeshStandardMaterial({ color: '#4a3a2b', roughness: 0.95 })
    const foliageMat = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 })
    const trunks = new InstancedMesh(trunkGeo, trunkMat, count)
    const foliage = new InstancedMesh(mergedFoliage, foliageMat, count)
    trunks.frustumCulled = false
    foliage.frustumCulled = false
    const matrix = new Matrix4()
    const q = new Quaternion()
    const color = new Color()
    const density = this.airport.treeDensity
    const isDesert = this.airport.biome === 'desert'
    const flatR = this.airport.flatRadius + 120
    let placed = 0
    let attempts = 0
    const maxAttempts = count * 14
    while (placed < count && attempts < maxAttempts) {
      attempts++
      const angle = rand() * Math.PI * 2
      const dist = flatR + 100 + Math.pow(rand(), 0.75) * 9200
      const x = Math.sin(angle) * dist
      const z = -Math.cos(angle) * dist
      const veg = this.noise.fbm(x * 0.0009 + 3, z * 0.0009 - 8, 3) * 0.5 + 0.5
      if (veg < 1 - density * 0.85) continue
      const h = this.terrain.height(x, z)
      if (h < this.airport.seaLevel + 2.2) continue
      if (this.terrain.slope(x, z) > 0.62) continue
      const rel = h - this.airport.elevation
      if (rel > 700) continue
      // Keep clear of the runway corridor and immediate airport
      if (Math.hypot(x, z) < flatR) continue
      const scale = (isDesert ? 0.55 : 0.75) + rand() * (isDesert ? 0.4 : 0.75)
      q.setFromAxisAngle(new Vector3(0, 1, 0), rand() * Math.PI * 2)
      matrix.compose(new Vector3(x, h - 0.35, z), q, new Vector3(scale, scale * (0.85 + rand() * 0.4), scale))
      trunks.setMatrixAt(placed, matrix)
      foliage.setMatrixAt(placed, matrix)
      if (isDesert) {
        color.setHSL(0.19 + rand() * 0.04, 0.32, 0.27 + rand() * 0.08)
      } else {
        color.setHSL(0.26 + rand() * 0.06, 0.34 + rand() * 0.12, 0.19 + rand() * 0.11)
      }
      foliage.setColorAt(placed, color)
      placed++
    }
    trunks.count = placed
    foliage.count = placed
    trunks.instanceMatrix.needsUpdate = true
    foliage.instanceMatrix.needsUpdate = true
    if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true
    this.placedTrees = placed
    this.treeGroup.add(trunks, foliage)
  }

  /* ------------------------------------------------------------------ */
  /* Static scenery: roads and villages                                  */
  /* ------------------------------------------------------------------ */
  private buildStatic() {
    const rand = mulberry32(this.airport.seed + 4321)
    const roadMat = new MeshStandardMaterial({ color: '#3f4145', roughness: 0.9, metalness: 0.02 })
    const hRad = (this.airport.runways[0].heading * Math.PI) / 180
    const side = this.airport.terminalSide

    // Road leaves the terminal side of the airfield and winds into the countryside
    const baseBearing = this.airport.runways[0].heading + 90 * side
    for (let r = 0; r < 2; r++) {
      const bearing = ((baseBearing + (r === 0 ? 0 : 205)) * Math.PI) / 180
      const dx = Math.sin(bearing)
      const dz = -Math.cos(bearing)
      const px = -dz
      const pz = dx
      const pts: Vector3[] = []
      const startDist = this.airport.flatRadius * 0.92
      const length = 7200
      for (let i = 0; i <= 96; i++) {
        const t = i / 96
        const d = startDist + t * length
        const wiggle = Math.sin(t * Math.PI * 2.3 + r * 2.1) * 190 * t + Math.sin(t * 11 + r) * 30 * t
        const x = dx * d + px * wiggle
        const z = dz * d + pz * wiggle
        const y = Math.max(this.terrain.height(x, z), this.airport.seaLevel + 0.5) + 0.45
        pts.push(new Vector3(x, y, z))
      }
      const road = new Mesh(makeRoadGeometry(pts, 8), roadMat)
      road.receiveShadow = true
      this.staticGroup.add(road)
      // Street lamps leave a trail of warm points along the road at night.
      for (let i = 3; i < pts.length; i += 4) {
        const p = pts[i]
        const s = i % 8 === 3 ? 1 : -1
        this.settlementLights.push({
          x: p.x + px * s * 9,
          y: p.y + 7.5,
          z: p.z + pz * s * 9,
          r: 1.0,
          g: 0.68 + rand() * 0.08,
          b: 0.36 + rand() * 0.1,
        })
      }
      void hRad
    }

    // A few village clusters of instanced houses
    const houseCount =
      this.quality === 'ultra' ? 100 : this.quality === 'very-high' ? 84 : this.quality === 'high' ? 70 : this.quality === 'medium' ? 46 : 18
    const bodyGeo = new BoxGeometry(1, 1, 1)
    const roofGeo = new ConeGeometry(1, 1, 4)
    roofGeo.rotateY(Math.PI / 4)
    const bodyMat = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 })
    const roofMat = new MeshStandardMaterial({ color: '#8a5a45', roughness: 0.85 })
    this.houseBodyMat = bodyMat
    const bodies = new InstancedMesh(bodyGeo, bodyMat, houseCount)
    const roofs = new InstancedMesh(roofGeo, roofMat, houseCount)
    bodies.frustumCulled = false
    roofs.frustumCulled = false
    const mat4 = new Matrix4()
    const q = new Quaternion()
    const c = new Color()
    const clusters: { x: number; z: number }[] = []
    let guard = 0
    while (clusters.length < 3 && guard < 80) {
      guard++
      const ang = rand() * Math.PI * 2
      const d = 3200 + rand() * 3800
      const x = Math.sin(ang) * d
      const z = -Math.cos(ang) * d
      if (Math.hypot(x, z) < this.airport.flatRadius + 900) continue
      const h = this.terrain.height(x, z)
      if (h < this.airport.seaLevel + 3) continue
      if (this.terrain.slope(x, z) > 0.3) continue
      clusters.push({ x, z })
    }
    let placed = 0
    for (const cluster of clusters) {
      for (let k = 0; k < Math.ceil(houseCount / clusters.length) && placed < houseCount; k++) {
        const ox = (rand() - 0.5) * 520
        const oz = (rand() - 0.5) * 520
        const x = cluster.x + ox
        const z = cluster.z + oz
        const h = this.terrain.height(x, z)
        if (h < this.airport.seaLevel + 2 || this.terrain.slope(x, z) > 0.4) continue
        const w = 8 + rand() * 6
        const d = 8 + rand() * 6
        const bh = 4.5 + rand() * 4.5
        const rot = rand() * Math.PI * 2
        q.setFromAxisAngle(new Vector3(0, 1, 0), rot)
        mat4.compose(new Vector3(x, h + bh / 2 - 0.2, z), q, new Vector3(w, bh, d))
        bodies.setMatrixAt(placed, mat4)
        mat4.compose(new Vector3(x, h + bh + 1.35, z), q, new Vector3(w * 0.82, 2.9, d * 0.82))
        roofs.setMatrixAt(placed, mat4)
        const warm = rand()
        c.setRGB(0.78 + warm * 0.16, 0.75 + warm * 0.14, 0.66 + warm * 0.16)
        bodies.setColorAt(placed, c)
        c.setRGB(0.42 + rand() * 0.2, 0.27 + rand() * 0.12, 0.2 + rand() * 0.08)
        roofs.setColorAt(placed, c)
        // Lit windows: one or two warm points per house.
        const lit = 1 + (rand() < 0.4 ? 1 : 0)
        for (let l = 0; l < lit; l++) {
          const cool = rand() < 0.25
          this.settlementLights.push({
            x: x + (rand() - 0.5) * 10,
            y: h + 1.6 + rand() * Math.min(4.5, bh),
            z: z + (rand() - 0.5) * 10,
            r: cool ? 0.82 : 1.0,
            g: cool ? 0.9 : 0.8 + rand() * 0.08,
            b: cool ? 1.0 : 0.52 + rand() * 0.18,
          })
        }
        placed++
      }
    }
    bodies.count = placed
    roofs.count = placed
    bodies.instanceMatrix.needsUpdate = true
    roofs.instanceMatrix.needsUpdate = true
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true
    if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true
    this.staticGroup.add(bodies, roofs)

    for (const cluster of clusters) this.townSeeds.push({ x: cluster.x, z: cluster.z })

    // A scattering of farmland patches: large subtle colour quads are omitted for performance;
    // instead a handful of grain silos give the villages a recognisable silhouette.
    const siloMat = new MeshStandardMaterial({ color: '#cfcabd', roughness: 0.7, metalness: 0.2 })
    for (const cluster of clusters.slice(0, 2)) {
      for (let i = 0; i < 2; i++) {
        const x = cluster.x + (rand() - 0.5) * 260
        const z = cluster.z + (rand() - 0.5) * 260
        const h = this.terrain.height(x, z)
        if (h < this.airport.seaLevel + 2) continue
        const silo = new Mesh(new CylinderGeometry(3.2, 3.2, 12, 12), siloMat)
        silo.position.set(x, h + 6, z)
        this.staticGroup.add(silo)
        const cap = new Mesh(new ConeGeometry(3.5, 3, 12), siloMat)
        cap.position.set(x, h + 13.5, z)
        this.staticGroup.add(cap)
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Night settlement & highway lighting                                 */
  /* ------------------------------------------------------------------ */
  private buildSettlementLights() {
    const rand = mulberry32(this.airport.seed + 9090)
    const q = this.quality
    const townCount = q === 'ultra' ? 22 : q === 'very-high' ? 18 : q === 'high' ? 14 : q === 'medium' ? 10 : 6
    const perTown = q === 'ultra' ? 40 : q === 'very-high' ? 34 : q === 'high' ? 28 : q === 'medium' ? 22 : 14
    let towns = 0
    let guard = 0
    while (towns < townCount && guard < townCount * 12) {
      guard++
      const ang = rand() * Math.PI * 2
      const dist = 5800 + Math.pow(rand(), 0.8) * 7600
      const cx = Math.sin(ang) * dist
      const cz = -Math.cos(ang) * dist
      const ch = this.terrain.height(cx, cz)
      if (ch < this.airport.seaLevel + 2.5) continue
      if (this.terrain.slope(cx, cz) > 0.42) continue
      const radius = 220 + rand() * 520
      const n = Math.max(6, Math.round(perTown * (0.55 + rand() * 0.75)))
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2
        const r = Math.pow(rand(), 0.7) * radius
        const x = cx + Math.cos(a) * r
        const z = cz + Math.sin(a) * r
        const h = this.terrain.height(x, z)
        if (h < this.airport.seaLevel + 1.5) continue
        const cool = rand() < 0.3
        this.settlementLights.push({
          x,
          y: h + 3 + rand() * 14,
          z,
          r: cool ? 0.8 : 1.0,
          g: cool ? 0.88 : 0.7 + rand() * 0.14,
          b: cool ? 1.0 : 0.38 + rand() * 0.2,
        })
      }
      towns++
    }
    // One additive points draw call, capped per quality tier.
    const maxPoints = q === 'low' ? 260 : q === 'medium' ? 420 : q === 'high' ? 640 : q === 'very-high' ? 800 : 1000
    const points = this.settlementLights.slice(0, maxPoints)
    this.settlementLights = []
    if (!points.length) return
    const pos = new Float32Array(points.length * 3)
    const col = new Float32Array(points.length * 3)
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      pos[i * 3] = p.x
      pos[i * 3 + 1] = p.y
      pos[i * 3 + 2] = p.z
      col[i * 3] = p.r
      col[i * 3 + 1] = p.g
      col[i * 3 + 2] = p.b
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(pos, 3))
    geo.setAttribute('color', new BufferAttribute(col, 3))
    const tex = makeGlowTexture()
    this.cityLightTexture = tex
    const mat = new PointsMaterial({
      map: tex,
      vertexColors: true,
      size: 30,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: true,
      toneMapped: false,
    })
    const pts = new Points(geo, mat)
    pts.name = 'city-lights'
    pts.frustumCulled = false
    pts.visible = false
    pts.renderOrder = 2
    this.cityLights = pts
    this.cityLightMat = mat
    this.staticGroup.add(pts)
  }

  /* ------------------------------------------------------------------ */
  /* Clouds                                                              */
  /* ------------------------------------------------------------------ */
  private buildClouds() {
    const w = this.weather
    const rand = mulberry32(this.airport.seed + 777)
    const count = Math.round(this.preset.cloudCount * Math.max(0.18, w.cloudCover))
    this.cloudCount = count
    if (count <= 0) return
    const isStorm = w.id === 'storm'
    const isOvercast = w.id === 'overcast' || w.id === 'rain' || w.id === 'storm'

    // One instanced billboard draw for the entire sky instead of one Sprite per cloud.
    const base = new PlaneGeometry(1, 1)
    const geo = new InstancedBufferGeometry()
    geo.index = base.index
    geo.setAttribute('position', base.getAttribute('position'))
    geo.setAttribute('uv', base.getAttribute('uv'))
    base.dispose()
    geo.instanceCount = count

    const centers = new Float32Array(count * 3)
    const sizes = new Float32Array(count * 2)
    const angles = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const ang = rand() * Math.PI * 2
      const dist = isOvercast ? 500 + rand() * 10500 : 900 + rand() * 10500
      const x = Math.sin(ang) * dist
      const z = -Math.cos(ang) * dist
      const baseAlt =
        this.airport.elevation + (isStorm ? 250 + rand() * (w.cloudTop - 100) : w.cloudBase + rand() * (w.cloudTop - w.cloudBase))
      // Ensure no cloud ceiling immediately over the runway below 400 ft AGL
      const nearAirport = Math.hypot(x, z) < 1200
      const y = nearAirport ? Math.max(baseAlt, this.airport.elevation + 480) : baseAlt
      const size =
        (isStorm ? 1500 + rand() * 1100 : isOvercast ? 820 + rand() * 820 : 380 + rand() * 620) * (0.8 + w.cloudDensity * 0.5)
      centers[i * 3] = x
      centers[i * 3 + 1] = y
      centers[i * 3 + 2] = z
      sizes[i * 2] = size * (1.4 + rand() * 0.6)
      sizes[i * 2 + 1] = size * (0.5 + rand() * 0.22)
      angles[i] = (rand() - 0.5) * 0.5
    }
    geo.setAttribute('iCenter', new InstancedBufferAttribute(centers, 3))
    geo.setAttribute('iSize', new InstancedBufferAttribute(sizes, 2))
    geo.setAttribute('iAngle', new InstancedBufferAttribute(angles, 1))

    const opacity = (isStorm ? 0.78 : isOvercast ? 0.64 : 0.5) + w.cloudDensity * 0.24
    const mat = new ShaderMaterial({
      uniforms: {
        map: { value: this.cloudTexture },
        uColor: { value: new Color('#ffffff') },
        uOpacity: { value: opacity },
        fogColor: { value: new Color('#a9bfd0') },
        fogDensity: { value: w.fogDensity },
      },
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
    })
    this.cloudGeo = geo
    this.cloudMat = mat
    const mesh = new Mesh(geo, mat)
    mesh.name = 'clouds'
    mesh.frustumCulled = false
    mesh.renderOrder = -0.5
    this.cloudGroup.add(mesh)
  }

  private buildRain() {
    const count = this.preset.rainCount
    const positions = new Float32Array(count * 3)
    const rand = mulberry32(this.airport.seed + 2025)
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rand() - 0.5) * 220
      positions[i * 3 + 1] = rand() * 110
      positions[i * 3 + 2] = (rand() - 0.5) * 220
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(positions, 3))
    const mat = new PointsMaterial({
      map: makeRainTexture(),
      color: '#c8d8ea',
      size: 1.3,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.45 + this.weather.rain * 0.3,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
    })
    this.rain = new Points(geo, mat)
    this.rain.frustumCulled = false
    this.scene.add(this.rain)
    this.rainPositions = positions
  }

  /* ------------------------------------------------------------------ */
  /* Ground height for physics/placement                                 */
  /* ------------------------------------------------------------------ */
  groundHeight = (x: number, z: number): number => {
    const a = this.airport
    // The sea / lake / river surface is solid for the undercarriage: never let
    // wheels sink below the water plane, and keep it continuous with the shore.
    const terrainH = this.terrain.height(x, z)
    const base = Math.max(terrainH, a.seaLevel)
    const surf = a.elevation + 0.2
    // Paved surfaces sit 0.38 m above the graded grass (the runway base slab is
    // visible in the scenery). For physics, ramp between grass and pavement over
    // a short shoulder so wheels never hit a vertical step at a surface edge.
    const SHOULDER = 2.5
    let paved = 0

    for (const rw of a.runways) {
      const heading = (rw.heading * Math.PI) / 180
      const dx = x - rw.offset.x
      const dz = z - rw.offset.z
      const along = dx * Math.sin(heading) - dz * Math.cos(heading)
      const across = dx * Math.cos(heading) + dz * Math.sin(heading)
      const fl = 1 - smoothstep(rw.length / 2, rw.length / 2 + SHOULDER, Math.abs(along))
      const fw = 1 - smoothstep(rw.width / 2, rw.width / 2 + SHOULDER, Math.abs(across))
      paved = Math.max(paved, fl * fw)
    }

    // Taxiway / apron band on the terminal side of the primary runway.
    const primary = a.runways[0]
    const hRad = (primary.heading * Math.PI) / 180
    const along = x * Math.sin(hRad) - z * Math.cos(hRad)
    const across = x * Math.cos(hRad) + z * Math.sin(hRad)
    const lateral = across * a.terminalSide
    const outer = primary.width / 2 + 47 + 190
    const alongRange = primary.length / 2 - 60
    const bandAlong = 1 - smoothstep(alongRange, alongRange + SHOULDER, Math.abs(along))
    const bandIn = smoothstep(44 - SHOULDER, 44, lateral)
    const bandOut = 1 - smoothstep(outer, outer + SHOULDER, lateral)
    paved = Math.max(paved, bandAlong * bandIn * bandOut)

    return paved > 0 ? base + (surf - base) * paved : base
  }

  spawnPoint(): Vector3 {
    return this.airportBuild.spawn.clone()
  }

  /* ------------------------------------------------------------------ */
  /* Per-frame environment                                               */
  /* ------------------------------------------------------------------ */
  update(
    dt: number,
    cameraPosition: Vector3,
    focus: Vector3,
    hour: number,
    time: number,
    windFromDeg: number,
    windSpeed: number,
  ) {
    const w = this.weather
    const sunDir = sunDirectionAt(hour, this.tmpSunDir)
    this.state.sunDirection.copy(sunDir)
    this.state.sunElevation = sunDir.y

    const sunElev = sunDir.y
    const dayF = smoothstep(-0.16, 0.14, sunElev)
    const sunsetF = Math.exp(-Math.pow((sunElev - 0.02) / 0.17, 2)) * (w.cloudCover > 0.85 ? 0.28 : 1)
    const night = sunElev < -0.02
    this.state.isNight = night

    /* ---------------- Horizon / fog colour ---------------- */
    const dayHorizon = this.tmpColor.copy(C_DAY_HORIZON).lerp(this.skyTintColor, 0.32)
    const horizon = this.tmpColor2.copy(C_NIGHT_HORIZON).lerp(dayHorizon, dayF)
    if (sunsetF > 0.01) horizon.lerp(C_SUNSET, sunsetF * 0.8)
    if (w.id === 'overcast') horizon.lerp(C_STORM_GREY, 0.55 * dayF)
    else if (w.id === 'rain') horizon.lerp(C_STORM_GREY, 0.68 * dayF)
    else if (w.id === 'storm') horizon.lerp(C_STORM_DARK, 0.82)
    else if (w.id === 'fog') {
      // reuse tmpColor (dayHorizon is no longer needed)
      horizon.lerp(this.tmpColor.copy(C_FOG_GREY).multiplyScalar(0.25 + dayF * 0.75), 0.85)
    } else if (w.id === 'partly') horizon.lerp(C_PARTLY_BLUE, 0.3)
    this.state.skyColor.copy(horizon)

    const fog = this.scene.fog as FogExp2
    fog.color.copy(horizon)
    fog.density = w.fogDensity * (night ? 1.2 : 1) * (1 + (1 - dayF) * 0.25)

    /* ---------------- Sky shader ---------------- */
    const skyMat = this.sky.material as ShaderMaterial
    const sunForSky = this.tmpDir.copy(sunDir)
    if (sunDir.y < -0.1) {
      // keep the sky shader stable below the horizon; lighting switches to the moon
      sunForSky.y = -0.1
    }
    skyMat.uniforms.sunPosition.value.copy(sunForSky).multiplyScalar(25000)
    // three's Sky deprecated its turbidity uniform; fold it into mieCoefficient instead.
    const turbidity =
      2.2 + (w.id === 'fog' || w.id === 'overcast' || w.id === 'rain' ? 7 : w.id === 'storm' ? 14 : 1.5)
    skyMat.uniforms.rayleigh.value =
      w.id === 'clear' ? 1.1 : w.id === 'partly' ? 1.6 : w.id === 'storm' ? 2.8 : w.id === 'rain' ? 1.4 : 1.9
    skyMat.uniforms.mieCoefficient.value = (0.004 + w.fogDensity * 8 + (w.id === 'fog' ? 0.02 : 0)) * (turbidity / 2)
    skyMat.uniforms.mieDirectionalG.value = 0.8

    /* ---------------- Sun / moon light ---------------- */
    const useMoon = sunElev < -0.04
    const moonDir = sunDirectionAt(hour + 12, this.tmpMoonDir)
    const lightDir = useMoon ? moonDir : sunDir
    if (!useMoon) {
      const warm = 1 - smoothstep(0.02, 0.35, sunElev)
      this.sun.color.copy(C_DAY_SUN).lerp(C_SUN_WARM, warm * 0.85)
      this.sun.intensity = w.sunIntensity * smoothstep(-0.04, 0.18, sunElev) * (this.quality === 'low' ? 1.1 : 1)
    } else {
      this.sun.color.copy(C_MOON_SUN)
      this.sun.intensity = 0.42 * (0.6 + w.ambient * 0.4)
    }
    if (this.lightningLevel > 0.01) {
      this.sun.intensity += this.lightningLevel * 6
    }
    // Shadow follow: snap the light target to the shadow-map texel grid in the
    // horizontal plane so shadows do not shimmer while the aircraft moves.
    const target = this.tmpFocus.copy(focus)
    if (this.preset.shadows) {
      const texel = 260 / this.preset.shadowMapSize
      const hx = lightDir.z
      const hz = -lightDir.x
      const hl = Math.hypot(hx, hz)
      if (hl > 1e-4) {
        const ax = hx / hl
        const az = hz / hl
        const u = focus.x * ax + focus.z * az
        const v = -focus.x * az + focus.z * ax
        const du = Math.round(u / texel) * texel - u
        const dv = Math.round(v / texel) * texel - v
        target.x = focus.x + du * ax - dv * az
        target.z = focus.z + du * az + dv * ax
      }
    }
    this.sun.position.copy(target).addScaledVector(lightDir, 300)
    this.sun.target.position.copy(target)
    this.sun.target.updateMatrixWorld()

    this.hemi.color.copy(horizon).lerp(C_HEMI_DAY, 0.35 * dayF)
    this.hemi.groundColor.copy(this.groundTintColor).multiplyScalar(0.18 + dayF * 0.28)
    this.hemi.intensity = lerp(0.24, 1.05, dayF) * w.ambient + this.lightningLevel * 1.5
    this.ambient.intensity = lerp(0.035, 0.12, dayF) * w.ambient

    this.exposure = lerp(0.82, 0.56, dayF)
    if (w.id === 'overcast') this.exposure = lerp(0.82, 0.6, dayF)
    else if (w.id === 'rain') this.exposure = lerp(0.84, 0.52, dayF)
    else if (w.id === 'storm') this.exposure = lerp(0.9, 0.5, dayF)
    this.state.exposure = this.exposure

    /* ---------------- Water ---------------- */
    const waterMat = this.water.material as MeshStandardMaterial
    waterMat.color.copy(this.waterBaseColor).lerp(horizon, 0.22).multiplyScalar(0.45 + dayF * 0.55)

    /* ---------------- Clouds ---------------- */
    const cloudBase = this.tmpColor.copy(C_CLOUD_NIGHT).lerp(C_CLOUD_DAY, dayF)
    if (sunsetF > 0.02) cloudBase.lerp(C_CLOUD_SUNSET, sunsetF * 0.55)
    if (w.id === 'storm') cloudBase.multiplyScalar(0.3)
    else if (w.id === 'rain') cloudBase.multiplyScalar(0.5)
    else if (w.id === 'overcast') cloudBase.multiplyScalar(0.78)
    if (this.cloudMat) {
      const u = this.cloudMat.uniforms
      ;(u.uColor.value as Color).copy(cloudBase).lerp(horizon, 0.12)
      ;(u.fogColor.value as Color).copy(horizon)
      u.fogDensity.value = fog.density
    }

    /* ---------------- Stars & moon ---------------- */
    if (this.stars) {
      const starMat = this.stars.material as PointsMaterial
      starMat.opacity = (1 - smoothstep(-0.05, -0.22, sunElev)) * (1 - w.cloudCover * 0.85)
      this.stars.visible = starMat.opacity > 0.02
      this.stars.position.copy(cameraPosition)
    }
    const moonMat = this.moon.material as MeshBasicMaterial
    moonMat.opacity = (1 - smoothstep(-0.05, -0.25, sunElev)) * (1 - w.cloudCover * 0.7)
    this.moon.visible = moonMat.opacity > 0.02
    this.moon.position.copy(cameraPosition).addScaledVector(moonDir, 16000)

    /* ---------------- Rain ---------------- */
    if (this.rain && this.rainPositions) {
      const arr = this.rainPositions
      const fall = 34 * dt
      const driftX = -Math.sin((windFromDeg * Math.PI) / 180) * (windSpeed * 0.35) * dt
      const driftZ = Math.cos((windFromDeg * Math.PI) / 180) * (windSpeed * 0.35) * dt
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= fall
        arr[i] += driftX
        arr[i + 2] += driftZ
        if (arr[i + 1] < -8) {
          arr[i + 1] += 110
          arr[i] = ((arr[i] + 110) % 220) - 110
          arr[i + 2] = ((arr[i + 2] + 110) % 220) - 110
        }
      }
      ;(this.rain.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true
      this.rain.position.copy(cameraPosition)
      this.rain.position.y -= 14
      this.rain.visible = w.rain > 0 && cameraPosition.y !== undefined
    }

    /* ---------------- Lightning ---------------- */
    if (this.lightningLight) {
      this.lightningTimer -= dt
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 3 + Math.random() * 6
        this.lightningLevel = 1
        const ang = Math.random() * Math.PI * 2
        const d = 800 + Math.random() * 2500
        this.lightningLight.position.set(
          cameraPosition.x + Math.sin(ang) * d,
          cameraPosition.y + 600,
          cameraPosition.z - Math.cos(ang) * d,
        )
      }
      this.lightningLevel *= Math.exp(-dt * 9)
      this.lightningLight.intensity = this.lightningLevel * 3.5e7 * w.lightning
    }

    /* ---------------- Airport ---------------- */
    this.airportBuild.update(hour, time, windFromDeg, windSpeed, sunElev)

    /* ---------------- Night settlement lighting ---------------- */
    if (this.cityLightMat) {
      const nightF = 1 - smoothstep(-0.08, 0.14, sunElev)
      const vis = w.id === 'fog' ? 0.4 : w.id === 'storm' || w.id === 'rain' ? 0.55 : w.id === 'overcast' ? 0.75 : 1
      const op = nightF * vis
      this.cityLightMat.opacity = op
      if (this.cityLights) this.cityLights.visible = op > 0.02
    }
    if (this.houseBodyMat) {
      const nightF = 1 - smoothstep(-0.08, 0.14, sunElev)
      this.houseBodyMat.emissive.setRGB(0.34, 0.24, 0.12)
      this.houseBodyMat.emissiveIntensity = nightF * 0.55
    }
  }

  dispose() {
    this.airportBuild.dispose()
    this.scene.remove(this.airportBuild.group)
    this.scene.remove(this.terrainGroup)
    this.terrainGroup.traverse((o) => {
      const m = o as Mesh
      m.geometry?.dispose()
      if (m.material) (m.material as MeshStandardMaterial).dispose()
    })
    this.scene.remove(this.treeGroup)
    this.treeGroup.traverse((o) => {
      const m = o as Mesh
      m.geometry?.dispose()
      const mat = m.material as MeshStandardMaterial | undefined
      mat?.dispose()
    })
    this.scene.remove(this.staticGroup)
    this.staticGroup.traverse((o) => {
      const m = o as Mesh
      m.geometry?.dispose()
      const mat = m.material as MeshStandardMaterial | undefined
      mat?.dispose()
    })
    this.scene.remove(this.cloudGroup)
    this.cloudGeo?.dispose()
    this.cloudMat?.dispose()
    this.cloudTexture.dispose()
    this.cityLightTexture?.dispose()
    if (this.rain) {
      this.scene.remove(this.rain)
      this.rain.geometry.dispose()
      ;(this.rain.material as PointsMaterial).dispose()
    }
    this.scene.remove(this.sky)
    ;(this.sky.material as ShaderMaterial).dispose()
    this.sky.geometry.dispose()
    this.scene.remove(this.sun, this.sun.target, this.hemi, this.ambient, this.water, this.moon, this.stars as unknown as Object3D)
    this.water.geometry.dispose()
    ;(this.water.material as MeshStandardMaterial).dispose()
    this.moon.geometry.dispose()
    ;(this.moon.material as MeshBasicMaterial).dispose()
    if (this.lightningLight) this.scene.remove(this.lightningLight)
    void this.tmpColor
  }
}

function mergeTwo(a: BufferGeometry, b: BufferGeometry): BufferGeometry {
  const posA = a.getAttribute('position')
  const posB = b.getAttribute('position')
  const normA = a.getAttribute('normal')
  const normB = b.getAttribute('normal')
  const uvA = a.getAttribute('uv')
  const uvB = b.getAttribute('uv')
  const positions = new Float32Array((posA.count + posB.count) * 3)
  const normals = new Float32Array((posA.count + posB.count) * 3)
  const uvs = new Float32Array((posA.count + posB.count) * 2)
  positions.set(posA.array as Float32Array, 0)
  positions.set(posB.array as Float32Array, posA.count * 3)
  if (normA && normB) {
    normals.set(normA.array as Float32Array, 0)
    normals.set(normB.array as Float32Array, posA.count * 3)
  }
  if (uvA && uvB) {
    uvs.set(uvA.array as Float32Array, 0)
    uvs.set(uvB.array as Float32Array, posA.count * 2)
  }
  const idxA = a.getIndex()
  const idxB = b.getIndex()
  const indices: number[] = []
  if (idxA) for (let i = 0; i < idxA.count; i++) indices.push(idxA.getX(i))
  if (idxB) for (let i = 0; i < idxB.count; i++) indices.push(idxB.getX(i) + posA.count)
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.setAttribute('normal', new BufferAttribute(normals, 3))
  geo.setAttribute('uv', new BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  a.dispose()
  b.dispose()
  return geo
}
