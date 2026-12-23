import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type Material,
} from 'three'
import { getAircraft } from '../data/aircraft'
import {
  controlSurfaceGeometry,
  decalMesh,
  fuselageStripe,
  loftFuselage,
  strutMesh,
  wingGeometry,
  type FuselageStation,
} from './geometry'
import { disposeTree, makeNavLight, makeWheel } from './parts'
import type { AircraftModel, ModelControlState } from './types'

export function buildF16(): AircraftModel {
  const spec = getAircraft('f16')
  const livery = spec.livery
  const group = new Group()
  const interior = new Group()

  const bodyMat = new MeshStandardMaterial({ color: livery.body, roughness: 0.42, metalness: 0.5 })
  const trimMat = new MeshStandardMaterial({ color: livery.trim, roughness: 0.45, metalness: 0.5 })
  const trimDarkMat = new MeshStandardMaterial({ color: livery.trimDark, roughness: 0.5, metalness: 0.45, side: DoubleSide })
  const radomeMat = new MeshStandardMaterial({ color: '#4c545c', roughness: 0.45, metalness: 0.4 })
  const darkMat = new MeshStandardMaterial({ color: '#131518', roughness: 0.8, metalness: 0.2, side: DoubleSide })
  const panelMat = new MeshStandardMaterial({ color: '#1c1f23', roughness: 0.78, metalness: 0.15 })
  const cabinMat = new MeshStandardMaterial({ color: livery.interior, roughness: 0.9 })
  const metalMat = new MeshStandardMaterial({ color: '#9a9fa6', roughness: 0.32, metalness: 0.85 })
  const glassMat = new MeshStandardMaterial({
    color: '#5c7a8f',
    roughness: 0.04,
    metalness: 0.95,
    transparent: true,
    opacity: 0.5,
    side: DoubleSide,
    depthWrite: false,
  })

  /* ------------------------------------------------------------------ */
  /* Fuselage                                                            */
  /* ------------------------------------------------------------------ */
  const stations: FuselageStation[] = [
    { z: -7.75, w: 0.05, h: 0.05, y: 0.06 },
    { z: -7.3, w: 0.24, h: 0.23, y: 0.04 },
    { z: -6.5, w: 0.42, h: 0.4, y: 0.0 },
    { z: -5.5, w: 0.54, h: 0.52, y: 0.0 },
    { z: -4.4, w: 0.66, h: 0.64, y: 0.02 },
    { z: -3.0, w: 0.78, h: 0.78, y: 0.05 },
    { z: -1.4, w: 0.95, h: 0.9, y: 0.06 },
    { z: 0.6, w: 1.06, h: 0.98, y: 0.07, p: 2.2 },
    { z: 2.6, w: 1.02, h: 0.92, y: 0.05, p: 2.2 },
    { z: 4.6, w: 0.84, h: 0.78, y: 0.03, p: 2.1 },
    { z: 6.3, w: 0.64, h: 0.6, y: 0.0 },
    { z: 7.3, w: 0.5, h: 0.48, y: 0.0 },
  ]
  const fuselage = new Mesh(loftFuselage(stations, 32), bodyMat)
  fuselage.castShadow = true
  group.add(fuselage)

  // Radome
  const radome = new Mesh(loftFuselage(stations.slice(0, 4), 24), radomeMat)
  group.add(radome)

  // Light belly / panel accents
  for (const side of [1, -1] as const) {
    const stripe = new Mesh(fuselageStripe(stations, side, 0.1, 0.1, -4.0, 5.8), trimMat)
    group.add(stripe)
  }
  const spine = new Mesh(new BoxGeometry(0.16, 0.08, 5.0), trimMat)
  spine.position.set(0, 1.03, 2.6)
  group.add(spine)

  // Ventral fins
  for (const side of [1, -1] as const) {
    const vf = new Mesh(
      wingGeometry({
        span: 1.15,
        rootChord: 1.8,
        tipChord: 0.5,
        thickness: 0.07,
        sweep: 0.8,
        zOffset: 0,
        chordSegments: 8,
        spanSegments: 6,
        tipRound: 0.7,
      }),
      trimDarkMat,
    )
    vf.geometry.rotateZ(-side * (Math.PI / 2.6))
    vf.position.set(side * 0.78, -0.55, 4.4)
    group.add(vf)
  }

  /* ------------------------------------------------------------------ */
  /* Bubble canopy                                                       */
  /* ------------------------------------------------------------------ */
  const canopy = new Mesh(new SphereGeometry(1, 30, 20, 0, Math.PI * 2, 0, Math.PI * 0.62), glassMat)
  canopy.scale.set(0.5, 0.64, 1.72)
  canopy.position.set(0, 0.58, -3.92)
  group.add(canopy)
  // Canopy sill rails — sides only so the instrument panel stays in view from the pilot's seat
  for (const side of [1, -1] as const) {
    const rail = new Mesh(new BoxGeometry(0.07, 0.075, 3.2), trimMat)
    rail.position.set(side * 0.44, 0.56, -3.9)
    group.add(rail)
  }

  /* ------------------------------------------------------------------ */
  /* Wings                                                               */
  /* ------------------------------------------------------------------ */
  const wingY = 0.02
  const wing = new Mesh(
    wingGeometry({
      span: 9.96,
      rootChord: 4.2,
      tipChord: 1.05,
      thickness: 0.06,
      dihedral: 0.1,
      sweep: 3.2,
      zOffset: 0.7,
      chordSegments: 16,
      spanSegments: 16,
      tipRound: 0.62,
    }),
    bodyMat,
  )
  wing.position.y = wingY
  wing.castShadow = true
  group.add(wing)

  // Leading-edge extensions (strakes)
  for (const side of [1, -1] as const) {
    const strake = new Mesh(
      wingGeometry({
        span: 1.5,
        rootChord: 2.6,
        tipChord: 0.25,
        thickness: 0.05,
        sweep: 1.2,
        zOffset: -2.0,
        chordSegments: 8,
        spanSegments: 8,
        tipRound: 0.8,
      }),
      bodyMat,
    )
    strake.position.set(side * 1.15, 0.3, 0.0)
    // mirror left strake around Z
    if (side < 0) strake.scale.x = -1
    group.add(strake)
  }

  // Flaperons
  const flaperons: Group[] = []
  for (const side of [1, -1] as const) {
    const g = new Group()
    const mesh = new Mesh(controlSurfaceGeometry(2.9, 0.82, 0.08), bodyMat)
    mesh.castShadow = true
    g.add(mesh)
    const a = 3.3 / 4.98
    g.position.set(side * 3.3, wingY + 0.1 * a + 0.05, 0.7 + 3.2 * a + (4.2 - 3.15 * a) / 2 + 0.03)
    g.userData.side = side
    flaperons.push(g)
    group.add(g)
  }

  group.add(makeNavLight('#ff3020', -4.98, wingY + 0.16, 3.75, 0.07))
  group.add(makeNavLight('#22ff66', 4.98, wingY + 0.16, 3.75, 0.07))

  /* ------------------------------------------------------------------ */
  /* Tail                                                                */
  /* ------------------------------------------------------------------ */
  const stabilators: Group[] = []
  for (const side of [1, -1] as const) {
    const g = new Group()
    const geo = wingGeometry({
      span: 2.9,
      rootChord: 2.5,
      tipChord: 1.0,
      thickness: 0.06,
      sweep: 1.4,
      zOffset: 0,
      dihedral: 0.1,
      chordSegments: 12,
      spanSegments: 10,
      tipRound: 0.65,
    })
    const mesh = new Mesh(geo, bodyMat)
    mesh.castShadow = true
    g.add(mesh)
    g.position.set(side * 1.55, 0.12, 6.25)
    g.userData.side = side
    stabilators.push(g)
    group.add(g)
  }

  const finGeo = wingGeometry({
    span: 2.95,
    rootChord: 3.7,
    tipChord: 1.15,
    thickness: 0.07,
    sweep: 1.9,
    zOffset: 5.65,
    chordSegments: 14,
    spanSegments: 12,
    tipRound: 0.62,
  })
  finGeo.rotateZ(Math.PI / 2)
  finGeo.translate(0, 0.5 + 1.475, 0)
  const fin = new Mesh(finGeo, trimDarkMat)
  fin.castShadow = true
  group.add(fin)

  // Fin top cap
  const finCap = new Mesh(new BoxGeometry(0.09, 0.2, 1.5), bodyMat)
  finCap.position.set(0, 3.5, 7.25)
  group.add(finCap)

  const rudder = new Group()
  const rudMesh = new Mesh(controlSurfaceGeometry(1.9, 0.5, 0.08), trimDarkMat)
  rudMesh.rotation.z = Math.PI / 2
  rudder.add(rudMesh)
  rudder.position.set(0, 2.05, 7.15)
  group.add(rudder)

  for (const side of [1, -1] as const) {
    const decal = decalMesh('AF 88-0413', 1.65, 0.34, '#d6d9dc', 74)
    decal.position.set(side * 0.16, 2.35, 6.4)
    decal.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2
    group.add(decal)
  }

  const beaconTop = makeNavLight('#ff2a1a', 0, 3.62, 7.2, 0.07)
  const beaconBottom = makeNavLight('#ff2a1a', 0, -0.82, 1.2, 0.07)
  group.add(beaconTop, beaconBottom)

  /* ------------------------------------------------------------------ */
  /* Intake & engine nozzle                                              */
  /* ------------------------------------------------------------------ */
  const intakeBox = new Mesh(new BoxGeometry(0.9, 0.5, 2.6), bodyMat)
  intakeBox.position.set(0, -0.72, -2.7)
  group.add(intakeBox)
  const intakeMouth = new Mesh(new PlaneGeometry(0.82, 0.42), darkMat)
  intakeMouth.position.set(0, -0.72, -4.02)
  group.add(intakeMouth)
  const intakeLip = new Mesh(new BoxGeometry(0.98, 0.08, 0.16), metalMat)
  intakeLip.position.set(0, -0.48, -4.05)
  group.add(intakeLip)
  const intakeLipBottom = intakeLip.clone()
  intakeLipBottom.position.y = -0.96
  group.add(intakeLipBottom)

  const nozzle = new Mesh(new CylinderGeometry(0.55, 0.45, 1.0, 24, 1, true), metalMat)
  nozzle.rotation.x = Math.PI / 2
  nozzle.position.set(0, 0, 7.6)
  group.add(nozzle)
  const nozzleInner = new Mesh(new CylinderGeometry(0.46, 0.4, 0.9, 20, 1, true), darkMat)
  nozzleInner.rotation.x = Math.PI / 2
  nozzleInner.position.set(0, 0, 7.6)
  group.add(nozzleInner)

  // Afterburner plume
  const flameMat = new MeshBasicMaterial({
    color: '#ff7b2e',
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  })
  const flameMatInner = new MeshBasicMaterial({
    color: '#8fc8ff',
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  })
  const flame = new Mesh(new ConeGeometry(0.44, 4.6, 20, 1, true), flameMat)
  flame.rotation.x = Math.PI / 2
  flame.position.set(0, 0, 10.2)
  const flameInner = new Mesh(new ConeGeometry(0.24, 2.6, 16, 1, true), flameMatInner)
  flameInner.rotation.x = Math.PI / 2
  flameInner.position.set(0, 0, 9.1)
  group.add(flame, flameInner)

  /* ------------------------------------------------------------------ */
  /* Landing gear                                                        */
  /* ------------------------------------------------------------------ */
  const gearNose = new Group()
  gearNose.add(strutMesh(new Vector3(0, 0, 0), new Vector3(0, -1.25, 0), 0.07, metalMat, 10))
  const nw = makeWheel(0.28, 0.16)
  nw.position.set(0, -1.62, 0)
  gearNose.add(nw)
  gearNose.position.set(0, 0.0, -4.2)
  group.add(gearNose)

  const gearMains: Group[] = []
  for (const side of [1, -1] as const) {
    const g = new Group()
    g.add(strutMesh(new Vector3(0, 0, 0), new Vector3(side * 0.5, -1.2, 0), 0.085, metalMat, 10))
    const w = makeWheel(0.33, 0.2)
    w.position.set(side * 0.52, -1.58, 0)
    g.add(w)
    const door = new Mesh(new BoxGeometry(0.06, 0.9, 1.4), bodyMat)
    door.position.set(side * 0.35, -0.55, 0.15)
    g.add(door)
    g.position.set(side * 1.35, -0.05, 1.9)
    group.add(g)
    gearMains.push(g)
  }

  /* ------------------------------------------------------------------ */
  /* Cockpit interior                                                    */
  /* ------------------------------------------------------------------ */
  const addInterior = (geo: BufferGeometry, mat: Material, x: number, y: number, z: number) => {
    const mesh = new Mesh(geo, mat)
    mesh.position.set(x, y, z)
    interior.add(mesh)
    return mesh
  }
  addInterior(new BoxGeometry(0.94, 0.07, 3.4), cabinMat, 0, 0.08, -3.7)
  // Instrument panel and glareshield hood — raised above the nose deck so the displays stay in view
  addInterior(new BoxGeometry(0.94, 0.27, 0.2), panelMat, 0, 0.735, -4.9)
  addInterior(new BoxGeometry(0.98, 0.04, 0.36), darkMat, 0, 0.892, -4.73)
  addInterior(new BoxGeometry(0.2, 0.2, 0.9), cabinMat, 0.43, 0.27, -4.2)
  addInterior(new BoxGeometry(0.2, 0.2, 0.9), cabinMat, -0.43, 0.27, -4.2)
  addInterior(new BoxGeometry(0.5, 0.86, 0.16), cabinMat, 0, 0.45, -2.35)
  addInterior(new BoxGeometry(0.46, 0.12, 0.5), cabinMat, 0, 0.13, -2.6)

  // Centre column between the display bezels: warning strip, panel knobs and gear handle
  addInterior(new BoxGeometry(0.15, 0.06, 0.02), darkMat, 0, 0.805, -4.796)
  const warnLightMat = new MeshBasicMaterial({ color: '#ffb347', toneMapped: false })
  const warnLight = new Mesh(new BoxGeometry(0.05, 0.02, 0.012), warnLightMat)
  warnLight.position.set(0, 0.812, -4.784)
  interior.add(warnLight)
  for (const ky of [0.745, 0.708]) {
    addInterior(new BoxGeometry(0.055, 0.03, 0.03), metalMat, 0, ky, -4.79)
  }
  addInterior(new BoxGeometry(0.022, 0.055, 0.025), metalMat, 0, 0.668, -4.79)
  addInterior(new BoxGeometry(0.032, 0.028, 0.03), warnLightMat, 0, 0.646, -4.784)

  /* Multi-function displays — small canvas-textured screens */
  const buildMfd = (kind: 'fcr' | 'hsi') => {
    const c = document.createElement('canvas')
    c.width = 192
    c.height = 176
    const g = c.getContext('2d')
    const green = 'rgba(128, 255, 190, 0.92)'
    if (g) {
      g.fillStyle = '#03120c'
      g.fillRect(0, 0, 192, 176)
      g.strokeStyle = green
      g.fillStyle = green
      g.lineWidth = 2
      g.lineJoin = 'round'
      g.shadowColor = 'rgba(80, 255, 150, 0.75)'
      g.shadowBlur = 4
      g.strokeRect(4, 4, 184, 168)
      g.font = '700 13px "Rajdhani", "Consolas", monospace'
      g.fillText(kind === 'fcr' ? 'FCR  RWS 40' : 'HSI  NAV', 12, 22)
      if (kind === 'fcr') {
        // B-scope grid, range arcs and radar contacts
        g.strokeStyle = 'rgba(128, 255, 190, 0.4)'
        g.lineWidth = 1.5
        for (let i = 0; i < 4; i++) {
          g.beginPath()
          g.moveTo(20 + i * 36, 108)
          g.lineTo(52 + i * 36, 34)
          g.stroke()
        }
        g.beginPath()
        g.arc(96, 126, 44, Math.PI * 1.3, Math.PI * 1.7)
        g.stroke()
        g.beginPath()
        g.arc(96, 126, 82, Math.PI * 1.3, Math.PI * 1.7)
        g.stroke()
        g.strokeStyle = green
        g.lineWidth = 2
        // Scan bar and contacts
        g.strokeRect(72, 52, 9, 9)
        g.strokeRect(104, 66, 9, 9)
        g.fillRect(138, 44, 8, 8)
        g.beginPath()
        g.moveTo(96, 126)
        g.lineTo(112, 58)
        g.stroke()
        g.font = '600 11px "Rajdhani", "Consolas", monospace'
        g.fillText('40', 14, 164)
        g.fillText('20', 88, 142)
        g.fillText('SECTOR', 128, 164)
      } else {
        // Compass rose, course pointer, heading box and deviation scale
        g.strokeStyle = 'rgba(128, 255, 190, 0.55)'
        g.beginPath()
        g.arc(96, 88, 52, 0, Math.PI * 2)
        g.stroke()
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6
          g.beginPath()
          g.moveTo(96 + Math.cos(a) * 44, 88 + Math.sin(a) * 44)
          g.lineTo(96 + Math.cos(a) * 52, 88 + Math.sin(a) * 52)
          g.stroke()
        }
        g.strokeStyle = green
        g.lineWidth = 2.5
        g.beginPath()
        g.moveTo(96, 88)
        g.lineTo(126, 44)
        g.stroke()
        g.beginPath()
        g.moveTo(126, 44)
        g.lineTo(116, 48)
        g.lineTo(122, 56)
        g.closePath()
        g.fill()
        g.beginPath()
        g.arc(96, 88, 4, 0, Math.PI * 2)
        g.fill()
        g.strokeRect(68, 142, 56, 22)
        g.font = '700 14px "Rajdhani", "Consolas", monospace'
        g.fillText('070', 84, 158)
        g.font = '600 11px "Rajdhani", "Consolas", monospace'
        g.fillText('W', 46, 92)
        g.fillText('E', 140, 92)
      }
    }
    const tex = new CanvasTexture(c)
    tex.colorSpace = SRGBColorSpace
    tex.minFilter = LinearFilter
    tex.magFilter = LinearFilter
    const mesh = new Mesh(new PlaneGeometry(0.22, 0.202), new MeshBasicMaterial({ map: tex }))
    return mesh
  }
  for (const side of [-1, 1] as const) {
    addInterior(new BoxGeometry(0.245, 0.225, 0.02), darkMat, side * 0.235, 0.74, -4.802)
    const mfd = buildMfd(side < 0 ? 'fcr' : 'hsi')
    mfd.position.set(side * 0.235, 0.74, -4.79)
    interior.add(mfd)
  }

  /* Head-up display — live symbology drawn onto the combiner glass */
  const hudCanvas = document.createElement('canvas')
  hudCanvas.width = 320
  hudCanvas.height = 300
  const hctx = hudCanvas.getContext('2d')
  const hudTex = new CanvasTexture(hudCanvas)
  hudTex.colorSpace = SRGBColorSpace
  hudTex.minFilter = LinearFilter
  hudTex.magFilter = LinearFilter
  const hud = new Mesh(
    new PlaneGeometry(0.3, 0.276),
    new MeshBasicMaterial({
      map: hudTex,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    }),
  )
  hud.position.set(0, 1.005, -4.74)
  hud.rotation.x = 0.16
  hud.renderOrder = 2
  interior.add(hud)
  addInterior(new BoxGeometry(0.11, 0.045, 0.11), darkMat, 0, 0.935, -4.82)

  const hudFont = (px: number, weight = 700) => `${weight} ${px}px "Rajdhani", "Consolas", monospace`
  const drawHud = (ias: number, alt: number, hdgRaw: number, pitch: number, roll: number, vs: number, g: number) => {
    if (!hctx) return
    const W = hudCanvas.width
    const H = hudCanvas.height
    const cx = W / 2
    const cy = 168
    const hdg = ((hdgRaw % 360) + 360) % 360
    hctx.clearRect(0, 0, W, H)
    hctx.strokeStyle = '#8dffbe'
    hctx.fillStyle = '#8dffbe'
    hctx.lineWidth = 3
    hctx.lineCap = 'round'
    hctx.lineJoin = 'round'
    hctx.shadowColor = 'rgba(80, 255, 150, 0.9)'
    hctx.shadowBlur = 6
    hctx.textAlign = 'center'
    hctx.textBaseline = 'middle'
    hctx.font = hudFont(22)

    // Heading tape + caret + numeric box
    hctx.save()
    hctx.beginPath()
    hctx.rect(40, 2, W - 80, 54)
    hctx.clip()
    const ppd = 2.7
    const first = Math.floor((hdg - 42) / 10) * 10
    for (let a = first; a <= hdg + 42; a += 10) {
      const x = cx + (a - hdg) * ppd
      const major = ((a % 30) + 30) % 30 === 0
      hctx.beginPath()
      hctx.moveTo(x, 38)
      hctx.lineTo(x, major ? 24 : 31)
      hctx.stroke()
      if (major) {
        const v = ((a % 360) + 360) % 360
        const lbl = v === 0 ? 'N' : v === 90 ? 'E' : v === 180 ? 'S' : v === 270 ? 'W' : String(v / 10).padStart(2, '0')
        hctx.fillText(lbl, x, 13)
      }
    }
    hctx.restore()
    hctx.beginPath()
    hctx.moveTo(cx, 45)
    hctx.lineTo(cx - 8, 55)
    hctx.lineTo(cx + 8, 55)
    hctx.closePath()
    hctx.fill()
    hctx.strokeRect(cx - 38, 59, 76, 34)
    hctx.font = hudFont(26)
    hctx.fillText(String(Math.round(hdg) % 360).padStart(3, '0'), cx, 77)

    // Pitch ladder, clipped to the centre window and rotated by bank angle
    hctx.save()
    hctx.beginPath()
    hctx.rect(94, 98, W - 188, 150)
    hctx.clip()
    hctx.translate(cx, cy)
    hctx.rotate((-roll * Math.PI) / 180)
    const ppdPitch = 17
    const lo = Math.floor((pitch - 9) / 5) * 5
    const hi = Math.ceil((pitch + 9) / 5) * 5
    hctx.font = hudFont(17, 600)
    for (let d = lo; d <= hi; d += 5) {
      const y = (pitch - d) * ppdPitch
      if (d === 0) {
        hctx.beginPath()
        hctx.moveTo(-64, y)
        hctx.lineTo(-15, y)
        hctx.moveTo(15, y)
        hctx.lineTo(64, y)
        hctx.moveTo(-64, y)
        hctx.lineTo(-64, y + 8)
        hctx.moveTo(64, y)
        hctx.lineTo(64, y - 8)
        hctx.stroke()
      } else {
        const half = d > 0 ? 38 : 32
        const tick = d > 0 ? 7 : -7
        hctx.beginPath()
        hctx.moveTo(-half, y)
        hctx.lineTo(-15, y)
        hctx.moveTo(15, y)
        hctx.lineTo(half, y)
        hctx.moveTo(-half, y)
        hctx.lineTo(-half, y + tick)
        hctx.moveTo(half, y)
        hctx.lineTo(half, y + tick)
        hctx.stroke()
        hctx.textAlign = 'right'
        hctx.fillText(String(Math.abs(d)), -half - 5, y)
        hctx.textAlign = 'center'
      }
    }
    hctx.restore()

    // Gun cross / boresight reticle
    hctx.beginPath()
    hctx.arc(cx, cy, 9, 0, Math.PI * 2)
    hctx.moveTo(cx - 34, cy)
    hctx.lineTo(cx - 15, cy)
    hctx.moveTo(cx + 15, cy)
    hctx.lineTo(cx + 34, cy)
    hctx.moveTo(cx, cy - 9)
    hctx.lineTo(cx, cy - 16)
    hctx.stroke()

    // Airspeed readout (left) and altitude readout (right)
    hctx.strokeRect(4, cy - 28, 86, 64)
    hctx.font = hudFont(38)
    hctx.textAlign = 'right'
    hctx.fillText(String(Math.max(0, Math.round(ias))), 86, cy + 1)
    hctx.font = hudFont(16, 600)
    hctx.fillText('IAS KT', 86, cy + 24)

    hctx.strokeRect(W - 90, cy - 28, 86, 64)
    hctx.textAlign = 'left'
    hctx.font = hudFont(38)
    hctx.fillText(String(Math.max(0, Math.round(alt))), W - 86, cy + 1)
    hctx.font = hudFont(16, 600)
    hctx.fillText('ALT FT', W - 86, cy + 24)

    // Bottom readouts: G, vertical speed trend and type
    hctx.font = hudFont(18, 600)
    hctx.textAlign = 'left'
    hctx.fillText(`G ${g.toFixed(1)}`, 8, 284)
    hctx.textAlign = 'center'
    const vsTxt = Math.abs(vs) < 40 ? 'VS 0' : `${vs > 0 ? '▲' : '▼'} ${Math.abs(Math.round(vs))}`
    hctx.fillText(vsTxt, cx, 284)
    hctx.textAlign = 'right'
    hctx.fillText('F-16C', W - 8, 284)

    hudTex.needsUpdate = true
  }

  // Side-stick
  const stick = new Group()
  const stickMesh = new Mesh(new CylinderGeometry(0.026, 0.03, 0.26, 8), darkMat)
  stickMesh.rotation.x = 0.25
  stickMesh.position.y = 0.13
  stick.add(stickMesh)
  const grip = new Mesh(new BoxGeometry(0.07, 0.15, 0.08), darkMat)
  grip.position.set(0, 0.3, -0.02)
  stick.add(grip)
  stick.position.set(0.24, 0.3, -4.35)
  interior.add(stick)

  // Canopy inner bow (the F-16 has a frameless bubble canopy — no centre post)
  interior.add(strutMesh(new Vector3(-0.47, 0.905, -4.54), new Vector3(0.47, 0.905, -4.54), 0.024, cabinMat))
  group.add(interior)

  let hudLast = -1

  const cameraAnchor = new Object3D()
  cameraAnchor.position.set(spec.cockpitEye.x, spec.cockpitEye.y, spec.cockpitEye.z)
  group.add(cameraAnchor)

  group.traverse((obj) => {
    const mesh = obj as Mesh
    if (mesh.isMesh && mesh.material !== glassMat) {
      if (!interior.getObjectById(mesh.id)) mesh.castShadow = true
    }
  })
  interior.traverse((obj) => {
    const mesh = obj as Mesh
    if (mesh.isMesh) mesh.castShadow = false
  })

  const update = (state: ModelControlState) => {
    for (const f of flaperons) {
      const side = f.userData.side as number
      f.rotation.x = state.flap * 0.4 + state.aileron * 0.34 * side
    }
    for (const st of stabilators) {
      const side = st.userData.side as number
      st.rotation.x = -state.elevator * 0.42 + state.aileron * 0.22 * side
    }
    rudder.rotation.y = state.rudder * 0.42
    stick.rotation.z = -state.aileron * 0.22
    stick.rotation.x = state.elevator * 0.25

    const ab = state.afterburner
    flameMat.opacity = 0.18 + ab * 0.55
    flameMatInner.opacity = 0.05 + ab * 0.65
    flame.visible = ab > 0.02
    flameInner.visible = ab > 0.02
    flame.scale.set(0.55 + ab * 0.55, 0.55 + ab * 0.55, 0.35 + ab * 0.9 + Math.sin(state.time * 40) * 0.03)
    flameInner.scale.set(0.55 + ab * 0.45, 0.55 + ab * 0.45, 0.3 + ab * 0.85)

    const g = state.gear
    gearNose.position.y = (1 - g) * 1.0
    gearNose.visible = g > 0.03
    for (const gm of gearMains) {
      gm.position.y = -0.05 + (1 - g) * 0.9
      gm.visible = g > 0.03
    }
    const blink = state.time % 0.9 < 0.1
    beaconTop.visible = blink
    beaconBottom.visible = blink

    // Refresh the HUD symbology at ~18 Hz
    if (hudLast < 0 || Math.abs(state.time - hudLast) > 0.055) {
      hudLast = state.time
      drawHud(
        state.ias ?? 0,
        state.altitude ?? 0,
        state.heading ?? 0,
        state.pitch ?? 0,
        state.roll ?? 0,
        state.vs ?? 0,
        state.gForce ?? 1,
      )
    }
  }

  const setCockpitMode = (inside: boolean) => {
    glassMat.opacity = inside ? 0.08 : 0.5
    glassMat.depthWrite = false
    glassMat.needsUpdate = true
  }

  return {
    group,
    cameraAnchor,
    update,
    setCockpitMode,
    dispose: () => disposeTree(group),
  }
}
