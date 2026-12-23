import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  SphereGeometry,
  Vector3,
  type Object3D,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { AirportRunway, AirportSpec } from '../data/airports'
import type { Terrain } from './terrain'
import { mulberry32 } from './noise'
import { mergeStaticMeshes } from './merge'

export interface RunwayInfo {
  center: Vector3
  heading: number
  length: number
  width: number
  elevation: number
  designator: string
}

export interface AirportBuild {
  group: Group
  runway: RunwayInfo
  /** aircraft spawn on the runway threshold (above the surface by gearHeight) */
  spawn: Vector3
  heading: number
  update(hour: number, time: number, windFromDeg: number, windSpeed: number, sunElevation?: number): void
  dispose(): void
}

function makeAsphaltTexture(seed: number): CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rand = mulberry32(seed)
  ctx.fillStyle = '#3a3d42'
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 9000; i++) {
    const v = 40 + Math.floor(rand() * 50)
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},${0.25 + rand() * 0.45})`
    const s = 1 + rand() * 2.2
    ctx.fillRect(rand() * size, rand() * size, s, s)
  }
  // faint longitudinal streaks
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(${rand() > 0.5 ? 255 : 0},${rand() > 0.5 ? 255 : 0},${rand() > 0.5 ? 255 : 0},0.025)`
    ctx.fillRect(rand() * size, 0, 2 + rand() * 8, size)
  }
  const tex = new CanvasTexture(canvas)
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function makeNumberTexture(text: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 256, 256)
  ctx.font = '900 210px "Arial Black", Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f2f2ee'
  ctx.save()
  ctx.translate(128, 136)
  ctx.scale(0.9, 1.05)
  ctx.fillText(text, 0, 0)
  ctx.restore()
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/** Convenience: horizontal plane at (x, y, z). */
function gc(w: number, d: number, x: number, y: number, z: number, rotY = 0): PlaneGeometry {
  const g = new PlaneGeometry(w, d)
  g.rotateX(-Math.PI / 2)
  if (rotY) g.rotateY(rotY)
  g.translate(x, y, z)
  return g
}

export function buildAirport(scene: Group | null, airport: AirportSpec, _terrain: Terrain, lightDensity = 1): AirportBuild {
  const group = new Group()
  const primary = airport.runways.find((r) => r.primary) ?? airport.runways[0]
  const headingRad = (primary.heading * Math.PI) / 180
  group.rotation.y = -headingRad
  group.position.set(0, 0, 0)
  const elev = airport.elevation
  const SURF = elev + 0.2

  const asphaltTex = makeAsphaltTexture(airport.seed)
  /** Every texture created in this build (clones included) is released in dispose(). */
  const ownedTextures: CanvasTexture[] = [asphaltTex]
  const concreteMat = new MeshStandardMaterial({ color: '#85837d', roughness: 0.95, metalness: 0.0 })
  const whiteMat = new MeshStandardMaterial({ color: '#ecece6', roughness: 0.72, metalness: 0.02 })
  const yellowMat = new MeshStandardMaterial({ color: '#dcb03c', roughness: 0.75, metalness: 0.02 })
  const buildingMat = new MeshStandardMaterial({ color: '#c9c7c0', roughness: 0.78, metalness: 0.1 })
  const buildingDarkMat = new MeshStandardMaterial({ color: '#4a4f56', roughness: 0.72, metalness: 0.2 })
  const roofMat = new MeshStandardMaterial({ color: '#70757c', roughness: 0.6, metalness: 0.3 })
  const glassMats: MeshStandardMaterial[] = []
  const makeGlass = (color: string) => {
    const m = new MeshStandardMaterial({
      color,
      roughness: 0.12,
      metalness: 0.55,
      emissive: new Color('#ffc46b'),
      emissiveIntensity: 0.02,
    })
    glassMats.push(m)
    return m
  }
  const terminalGlass = makeGlass('#31424f')
  const towerGlass = makeGlass('#263845')
  const hangarDoorMat = new MeshStandardMaterial({ color: '#5e646c', roughness: 0.55, metalness: 0.45 })

  const worldToLocal = (x: number, z: number): [number, number] => {
    return [x * Math.cos(headingRad) + z * Math.sin(headingRad), -x * Math.sin(headingRad) + z * Math.cos(headingRad)]
  }

  /* ------------------------------------------------------------------ */
  /* Runways                                                             */
  /* ------------------------------------------------------------------ */
  const buildRunwaySurface = (rw: AirportRunway, rwIndex: number) => {
    const [lx, lz] = rwIndex === 0 ? [0, 0] : worldToLocal(rw.offset.x, rw.offset.z)
    const len = rw.length
    const W = rw.width
    const hw = W / 2

    // Surface
    const tex = asphaltTex.clone()
    ownedTextures.push(tex)
    tex.needsUpdate = true
    tex.repeat.set(W / 22, len / 40)
    const surfMat = new MeshStandardMaterial({ map: tex, color: '#a4a8ad', roughness: 0.92, metalness: 0.02 })
    const surface = new Mesh(gc(W, len, lx, SURF, lz), surfMat)
    surface.receiveShadow = true
    surface.name = 'runway-surface'
    group.add(surface)
    // Sub-base giving the runway visual thickness
    const base = new Mesh(new BoxGeometry(W, 0.42, len), new MeshStandardMaterial({ color: '#3e4146', roughness: 0.95 }))
    base.position.set(lx, SURF - 0.22, lz)
    base.receiveShadow = true
    group.add(base)

    const white: PlaneGeometry[] = []
    const yellow: PlaneGeometry[] = []
    const P = 0.012 // paint sits just above the surface

    // Edge lines
    white.push(gc(0.5, len - 24, lx - (hw - 1.1), SURF + P, lz))
    white.push(gc(0.5, len - 24, lx + (hw - 1.1), SURF + P, lz))

    // Centerline dashes
    for (let z = -len / 2 + 62; z <= len / 2 - 62; z += 50) {
      white.push(gc(0.95, 30, lx, SURF + P, lz + z))
    }

    // Threshold piano keys
    const stripes = W >= 60 ? 12 : 8
    const margin = 3.0
    const gap = 1.0
    const stripeW = (hw - margin - margin - gap * (stripes - 1)) / stripes
    for (const end of [1, -1]) {
      const zc = end * (len / 2 - 8 - 15)
      for (let i = 0; i < stripes; i++) {
        const xOff = margin + i * (stripeW + gap) + stripeW / 2
        white.push(gc(stripeW, 30, lx + xOff, SURF + P, lz + zc))
        white.push(gc(stripeW, 30, lx - xOff, SURF + P, lz + zc))
      }
    }

    // Aiming point blocks
    for (const end of [1, -1]) {
      const zc = end * (len / 2 - 320)
      const xOff = W * 0.17
      white.push(gc(5.5, 46, lx + xOff, SURF + P, lz + zc))
      white.push(gc(5.5, 46, lx - xOff, SURF + P, lz + zc))
    }

    // Touchdown zone markings
    const tdzDistances = [150, 230, 430, 510]
    for (const end of [1, -1]) {
      for (const dist of tdzDistances) {
        if (dist > len / 2 - 60) continue
        const zc = end * (len / 2 - dist)
        for (const frac of W >= 60 ? [0.13, 0.26] : [0.14]) {
          white.push(gc(2.2, 24, lx + W * frac, SURF + P, lz + zc))
          white.push(gc(2.2, 24, lx - W * frac, SURF + P, lz + zc))
        }
      }
    }

    // Taxiway centerline yellow lines only for primary
    if (rwIndex === 0) {
      const taxiX = airport.terminalSide * (hw + 47)
      yellow.push(gc(0.45, len - 200, taxiX, SURF + 0.02, 0))
      for (const z of [-len / 2 + 140, -len / 6, len / 6, len / 2 - 140]) {
        yellow.push(gc(hw + 47 - 2, 0.45, airport.terminalSide * ((hw + 47 + 2 + hw) / 2 - hw), SURF + 0.02, z))
      }
    }

    const whiteMerged = white.length ? mergeGeometries(white, false) : null
    white.forEach((g) => g.dispose())
    if (whiteMerged) {
      const mesh = new Mesh(whiteMerged, whiteMat)
      mesh.receiveShadow = true
      mesh.renderOrder = 1
      group.add(mesh)
    }
    const yellowMerged = yellow.length ? mergeGeometries(yellow, false) : null
    yellow.forEach((g) => g.dispose())
    if (yellowMerged) {
      const mesh = new Mesh(yellowMerged, yellowMat)
      mesh.receiveShadow = true
      mesh.renderOrder = 1
      group.add(mesh)
    }

    // Runway designator numbers
    for (const [idx, end] of ([0, 1] as const).entries()) {
      const text = rw.designator[end]
      const texN = makeNumberTexture(text)
    ownedTextures.push(texN)
      const g = new PlaneGeometry(21, 27)
      g.rotateX(-Math.PI / 2)
      if (idx === 1) g.rotateY(Math.PI)
      // end 0: approach threshold at +Z (landing heading along -Z), end 1: far threshold at -Z
      const zc = (idx === 0 ? 1 : -1) * (len / 2 - 72)
      g.translate(lx, SURF + P * 1.5, lz + zc)
      const mat = new MeshStandardMaterial({
        map: texN,
        transparent: true,
        roughness: 0.75,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        depthWrite: false,
      })
      const mesh = new Mesh(g, mat)
      mesh.renderOrder = 2
      group.add(mesh)
    }
  }

  airport.runways.forEach((rw, i) => buildRunwaySurface(rw, i))

  /* ------------------------------------------------------------------ */
  /* Taxiway & apron                                                     */
  /* ------------------------------------------------------------------ */
  const hw = primary.width / 2
  const side = airport.terminalSide
  const len = primary.length
  const taxiX = side * (hw + 47)
  const taxiLen = len - 180
  const taxiAsphalt = new MeshStandardMaterial({ color: '#4a4d52', roughness: 0.93, metalness: 0.02 })
  const taxi = new Mesh(gc(20, taxiLen, taxiX, SURF - 0.01, 0), taxiAsphalt)
  taxi.receiveShadow = true
  group.add(taxi)
  // Connectors from runway to parallel taxiway
  const connectorZ = [-len / 2 + 140, -len / 6, len / 6, len / 2 - 140]
  const connectorGeos: PlaneGeometry[] = []
  for (const z of connectorZ) {
    connectorGeos.push(gc(hw + 47 - 4, 20, side * ((hw + 47 + hw) / 2), SURF - 0.005, z))
  }
  // Holding bays / apron
  const apronLen = Math.min(len * 0.5, 760)
  const apronW = 190
  connectorGeos.push(gc(apronW, apronLen, side * (hw + 47 + apronW / 2), SURF - 0.008, -apronLen * 0.15))
  const mergedTaxi = mergeGeometries(connectorGeos, false)
  connectorGeos.forEach((g) => g.dispose())
  if (mergedTaxi) {
    const mesh = new Mesh(mergedTaxi, taxiAsphalt)
    mesh.receiveShadow = true
    group.add(mesh)
  }
  const apron = new Mesh(
    gc(apronW, apronLen, side * (hw + 47 + apronW / 2), SURF + 0.004, -apronLen * 0.15),
    concreteMat,
  )
  apron.receiveShadow = true
  group.add(apron)

  // Apron stand lines
  const stands: PlaneGeometry[] = []
  const standCount = Math.floor(apronLen / 110)
  for (let i = 0; i < standCount; i++) {
    const z = -apronLen * 0.15 - apronLen / 2 + 70 + i * 110
    stands.push(gc(65, 0.4, side * (hw + 47 + 70), SURF + 0.02, z))
    stands.push(gc(0.4, 65, side * (hw + 47 + 102), SURF + 0.02, z))
  }
  if (stands.length) {
    const mergedStands = mergeGeometries(stands, false)
    stands.forEach((g) => g.dispose())
    if (mergedStands) {
      const mesh = new Mesh(mergedStands, yellowMat)
      group.add(mesh)
    }
  }

  /* ------------------------------------------------------------------ */
  /* Terminal, tower, hangars                                            */
  /* ------------------------------------------------------------------ */
  const buildings = new Group()
  const termX = side * (hw + 47 + apronW - 18)
  const termLen = Math.min(apronLen * 0.62, 380)
  const termH = 17
  const hall = new Mesh(new BoxGeometry(38, termH, termLen), buildingMat)
  hall.position.set(termX, elev + termH / 2, -apronLen * 0.15)
  hall.castShadow = false
  buildings.add(hall)
  const roof = new Mesh(new BoxGeometry(48, 1.2, termLen + 16), roofMat)
  roof.position.set(termX - side * 3, elev + termH + 0.6, -apronLen * 0.15)
  buildings.add(roof)
  // Curved-ish vault roof
  const vault = new Mesh(new CylinderGeometry(24, 24, termLen - 20, 16, 1, false, 0, Math.PI), roofMat)
  vault.rotation.z = Math.PI / 2
  vault.rotation.y = Math.PI / 2
  vault.scale.set(1, 1, 0.28)
  vault.position.set(termX, elev + termH + 0.6, -apronLen * 0.15)
  vault.rotation.set(Math.PI / 2, Math.PI / 2, 0)
  buildings.add(vault)

  // Terminal glass facade facing the apron
  const facadeX = termX - side * 19.1
  const facade = new Mesh(new PlaneGeometry(termLen - 20, 10), terminalGlass)
  facade.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2
  facade.position.set(facadeX, elev + 7.2, -apronLen * 0.15)
  buildings.add(facade)
  // Mullions
  const mullionMat = new MeshStandardMaterial({ color: '#d7d5cf', roughness: 0.6, metalness: 0.3 })
  for (let i = 0; i <= 12; i++) {
    const z = -apronLen * 0.15 - (termLen - 20) / 2 + (i * (termLen - 20)) / 12
    const mullion = new Mesh(new BoxGeometry(0.5, 10.6, 0.6), mullionMat)
    mullion.position.set(facadeX - side * 0.15, elev + 7.2, z)
    buildings.add(mullion)
  }
  // Canopy over kerb
  const canopy = new Mesh(new BoxGeometry(12, 0.5, termLen - 30), roofMat)
  canopy.position.set(facadeX - side * 6, elev + 12.5, -apronLen * 0.15)
  buildings.add(canopy)

  // Jet bridges
  for (let i = 0; i < Math.min(4, Math.max(1, standCount - 1)); i++) {
    const z = -apronLen * 0.15 - termLen / 2 + 110 + i * 120
    const bridge = new Mesh(new BoxGeometry(26, 3.0, 3.6), buildingMat)
    bridge.position.set(facadeX - side * 22, elev + 5.4, z)
    buildings.add(bridge)
    const pivot = new Mesh(new CylinderGeometry(1.6, 1.6, 4.6, 12), buildingDarkMat)
    pivot.position.set(facadeX - side * 35, elev + 2.3, z)
    buildings.add(pivot)
  }

  // Control tower
  const towerX = termX + side * 4
  const towerZ = -apronLen * 0.15 + termLen / 2 + 62
  const shaft = new Mesh(new CylinderGeometry(4.2, 5.6, 46, 16), buildingMat)
  shaft.position.set(towerX, elev + 23, towerZ)
  buildings.add(shaft)
  const cab = new Mesh(new CylinderGeometry(8.4, 7.4, 6.5, 16), towerGlass)
  cab.position.set(towerX, elev + 49, towerZ)
  buildings.add(cab)
  const cabRoof = new Mesh(new CylinderGeometry(9.6, 9, 1.0, 16), roofMat)
  cabRoof.position.set(towerX, elev + 52.8, towerZ)
  buildings.add(cabRoof)
  const antenna = new Mesh(new CylinderGeometry(0.16, 0.25, 9, 6), buildingDarkMat)
  antenna.position.set(towerX, elev + 57.5, towerZ)
  buildings.add(antenna)
  const beacon = new Mesh(
    new SphereGeometry(0.6, 10, 8),
    new MeshBasicMaterial({ color: '#ff3b2a', toneMapped: false }),
  )
  beacon.position.set(towerX, elev + 62.3, towerZ)
  buildings.add(beacon)

  // Hangars along the apron
  const hangarZs = [-apronLen * 0.15 - apronLen / 2 - 70, -apronLen * 0.15 - apronLen / 2 - 190]
  const hangarX = side * (hw + 47 + 95)
  const hangarShellMat = new MeshStandardMaterial({ color: '#aeb2b6', roughness: 0.55, metalness: 0.35, side: DoubleSide })
  for (const hz of hangarZs) {
    const radius = 24
    const width = 58
    const shell = new Mesh(new CylinderGeometry(radius, radius, width, 20, 1, false, 0, Math.PI), hangarShellMat)
    shell.rotation.z = Math.PI / 2
    shell.rotation.y = Math.PI / 2
    shell.position.set(hangarX, elev, hz)
    buildings.add(shell)
    const walls = new Mesh(new BoxGeometry(radius * 2, 11, width), buildingMat)
    walls.position.set(hangarX, elev + 5.5, hz)
    buildings.add(walls)
    // Door facing apron (toward runway)
    const door = new Mesh(new BoxGeometry(0.4, 15, width * 0.72), hangarDoorMat)
    door.position.set(hangarX - side * (radius + 0.4), elev + 8.5, hz)
    buildings.add(door)
  }

  // Fuel farm
  const tankMat = new MeshStandardMaterial({ color: '#d5d7d8', roughness: 0.45, metalness: 0.5 })
  for (let i = 0; i < 3; i++) {
    const tank = new Mesh(new CylinderGeometry(7, 7, 9, 18), tankMat)
    tank.position.set(termX + side * 32, elev + 4.5, towerZ + 40 + i * 18)
    buildings.add(tank)
  }

  group.add(buildings)

  /* ------------------------------------------------------------------ */
  /* Windsock                                                            */
  /* ------------------------------------------------------------------ */
  const windsock = new Group()
  const pole = new Mesh(new CylinderGeometry(0.12, 0.16, 9, 8), new MeshStandardMaterial({ color: '#dddddd', roughness: 0.6 }))
  pole.position.y = 4.5
  windsock.add(pole)
  const sockPivot = new Group()
  sockPivot.position.y = 8.8
  const sock = new Mesh(
    new ConeGeometry(1.1, 4.2, 12, 1, true),
    new MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.8, side: DoubleSide }),
  )
  sock.rotation.z = Math.PI / 2
  sock.position.x = 2.1
  sockPivot.add(sock)
  const sockRing = new Mesh(
    new ConeGeometry(0.55, 2.0, 12, 1, true),
    new MeshStandardMaterial({ color: '#f4f4f4', roughness: 0.8, side: DoubleSide }),
  )
  sockRing.rotation.z = Math.PI / 2
  sockRing.position.x = 4.4
  sockPivot.add(sockRing)
  windsock.add(sockPivot)
  windsock.position.set(side * (hw + 30), elev, len / 2 - 120)
  group.add(windsock)

  /* ------------------------------------------------------------------ */
  /* Airfield lighting                                                   */
  /* ------------------------------------------------------------------ */
  const nightLights = new Group()
  const positions: number[] = []
  const colors: number[] = []
  const pushLight = (x: number, y: number, z: number, c: [number, number, number]) => {
    positions.push(x, y, z)
    colors.push(c[0], c[1], c[2])
  }
  const warm: [number, number, number] = [1, 0.93, 0.74]
  const green: [number, number, number] = [0.15, 1, 0.42]
  const red: [number, number, number] = [1, 0.18, 0.12]
  const blue: [number, number, number] = [0.22, 0.42, 1]
  const seq: PlaneGeometry[] = []
  void seq
  for (const rw of airport.runways) {
    const isPrimary = rw === primary
    const [lx, lz] = isPrimary ? [0, 0] : worldToLocal(rw.offset.x, rw.offset.z)
    const hwR = rw.width / 2
    const step = lightDensity > 0.6 ? 60 : 100
    for (let z = -rw.length / 2 + 30; z <= rw.length / 2 - 30; z += step) {
      pushLight(lx - hwR - 1.5, SURF + 0.4, lz + z, warm)
      pushLight(lx + hwR + 1.5, SURF + 0.4, lz + z, warm)
    }
    // Threshold bars: green at approach end (+Z), red at departure end (-Z)
    for (let x = -hwR; x <= hwR; x += 3) {
      pushLight(lx + x, SURF + 0.4, lz + rw.length / 2 + 2.5, green)
      pushLight(lx + x, SURF + 0.4, lz - rw.length / 2 - 2.5, red)
    }
    // PAPI: four units left of TDZ
    const papiZ = lz + rw.length / 2 - 330
    const papiX = lx - hwR - 15
    for (let i = 0; i < 4; i++) pushLight(papiX, SURF + 1.2, papiZ - i * 9, i < 2 ? red : warm)
    // Taxiway blue edge lights (primary only)
    if (isPrimary) {
      const tx = airport.terminalSide * (hw + 47)
      for (let z = -rw.length / 2 + 130; z <= rw.length / 2 - 130; z += step) {
        pushLight(tx - 11.5, SURF + 0.4, z, blue)
        pushLight(tx + 11.5, SURF + 0.4, z, blue)
      }
    }
  }
  // Approach lighting system (ALSF-style) beyond the primary approach threshold
  for (let d = 30; d <= 420; d += 30) {
    const z = len / 2 + d
    pushLight(0, SURF + 1.0, z, warm)
    if (d % 60 === 0) {
      for (let x = -12; x <= 12; x += 6) {
        if (x !== 0) pushLight(x, SURF + 1.0, z, warm)
      }
    }
    if (d % 90 === 0) {
      pushLight(-16, SURF + 1.0, z, red)
      pushLight(16, SURF + 1.0, z, red)
    }
  }
  const lightGeo = new BufferGeometry()
  lightGeo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  lightGeo.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  const lightMat = new PointsMaterial({
    size: 3.0,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    toneMapped: false,
  })
  const lights = new Points(lightGeo, lightMat)
  lights.frustumCulled = false
  nightLights.add(lights)

  // Rotating aerodrome beacon (green/white sweep)
  const beaconA = new Mesh(new SphereGeometry(1.2, 10, 8), new MeshBasicMaterial({ color: '#d9ffd0', toneMapped: false }))
  beaconA.position.set(towerX + 12, elev + 46, towerZ)
  nightLights.add(beaconA)
  group.add(nightLights)

  /* ------------------------------------------------------------------ */
  /* Spawn point                                                         */
  /* ------------------------------------------------------------------ */
  // Collapse every static, non-animated airport mesh that shares a material
  // into one draw call (buildings, mullions, apron, taxiways, runway bases...).
  mergeStaticMeshes(group, new Set<Object3D>([nightLights, windsock, beacon]))

  const spawnLocalZ = len / 2 - 72
  const spawn = new Vector3(-spawnLocalZ * Math.sin(headingRad), SURF, spawnLocalZ * Math.cos(headingRad))

  if (scene) scene.add(group)

  const update = (hour: number, time: number, windFromDeg: number, windSpeed: number, sunElevation?: number) => {
    // Night factor from the actual sun elevation when available (so lights follow
    // the simulated sky, not a fixed clock), with an hour fallback for direct callers.
    let nightF: number
    if (sunElevation !== undefined) {
      nightF = sunElevation >= 0.16 ? 0 : sunElevation <= -0.08 ? 1 : (0.16 - sunElevation) / 0.24
    } else {
      const night = hour < 6.05 || hour > 18.3
      const twilight = (hour > 5.4 && hour < 6.4) || (hour > 17.9 && hour < 18.8)
      nightF = night ? 1 : twilight ? 0.55 : 0
    }
    lights.visible = nightF > 0.02
    lightMat.opacity = 0.55 + 0.45 * nightF
    nightLights.visible = lights.visible
    const glow = 0.03 + 1.47 * nightF
    for (const m of glassMats) m.emissiveIntensity = glow
    beaconA.visible = nightF > 0.6 && Math.sin(time * 2.2) > 0.2
    beacon.material instanceof MeshBasicMaterial && (beacon.material.color.set(nightF > 0.6 && Math.sin(time * 3.4) > 0 ? '#ff3b2a' : '#5a1410'))
    // Windsock points downwind. Local heading: wind coming from bearing B blows toward B+180.
    const dirRad = ((windFromDeg + 180 - primary.heading) * Math.PI) / 180
    sockPivot.rotation.y = dirRad
    const droop = Math.max(0.15, 1 - windSpeed / 14)
    sockPivot.rotation.z = -0.15 - droop * 0.9
  }

  const dispose = () => {
    group.traverse((obj) => {
      const mesh = obj as Mesh
      mesh.geometry?.dispose()
      const mat = mesh.material as MeshStandardMaterial | MeshStandardMaterial[] | undefined
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else mat?.dispose()
    })
    for (const tex of ownedTextures) tex.dispose()
  }

  return {
    group,
    runway: {
      center: new Vector3(0, elev, 0),
      heading: primary.heading,
      length: primary.length,
      width: primary.width,
      elevation: elev,
      designator: primary.designator[0],
    },
    spawn,
    heading: primary.heading,
    update,
    dispose,
  }
}
