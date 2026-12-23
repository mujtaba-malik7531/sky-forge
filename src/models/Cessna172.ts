import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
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
import { disposeTree, makeNavLight, makePropeller, makeWheel } from './parts'
import type { AircraftModel, ModelControlState } from './types'

function roundedWindow(width: number, height: number, radius: number): ShapeGeometry {
  const s = new Shape()
  const w = width / 2
  const h = height / 2
  const r = Math.min(radius, w, h)
  s.moveTo(-w + r, -h)
  s.lineTo(w - r, -h)
  s.quadraticCurveTo(w, -h, w, -h + r)
  s.lineTo(w, h - r)
  s.quadraticCurveTo(w, h, w - r, h)
  s.lineTo(-w + r, h)
  s.quadraticCurveTo(-w, h, -w, h - r)
  s.lineTo(-w, -h + r)
  s.quadraticCurveTo(-w, -h, -w + r, -h)
  return new ShapeGeometry(s, 6)
}

export function buildCessna172(): AircraftModel {
  const spec = getAircraft('c172')
  const livery = spec.livery
  const group = new Group()
  const interior = new Group()

  const bodyMat = new MeshStandardMaterial({ color: livery.body, roughness: 0.34, metalness: 0.22 })
  const trimMat = new MeshStandardMaterial({ color: livery.trim, roughness: 0.32, metalness: 0.3, side: DoubleSide })
  const trimDarkMat = new MeshStandardMaterial({ color: livery.trimDark, roughness: 0.4, metalness: 0.25, side: DoubleSide })
  const goldMat = new MeshStandardMaterial({ color: '#c9a24b', roughness: 0.35, metalness: 0.55, side: DoubleSide })
  const darkMat = new MeshStandardMaterial({ color: '#15171a', roughness: 0.85, metalness: 0.05 })
  const panelMat = new MeshStandardMaterial({ color: '#202327', roughness: 0.78, metalness: 0.12 })
  const cabinMat = new MeshStandardMaterial({ color: livery.interior, roughness: 0.92, metalness: 0.02 })
  const metalMat = new MeshStandardMaterial({ color: '#aeb3b8', roughness: 0.3, metalness: 0.85 })
  const glassMat = new MeshStandardMaterial({
    color: livery.glass,
    roughness: 0.06,
    metalness: 0.92,
    transparent: true,
    opacity: 0.86,
    side: DoubleSide,
    depthWrite: false,
  })

  /* ------------------------------------------------------------------ */
  /* Fuselage                                                            */
  /* ------------------------------------------------------------------ */
  const stations: FuselageStation[] = [
    { z: -4.7, w: 0.26, h: 0.26, y: 0.0 },
    { z: -4.5, w: 0.42, h: 0.42, y: 0.02 },
    { z: -4.0, w: 0.5, h: 0.52, y: 0.04 },
    { z: -3.3, w: 0.55, h: 0.62, y: 0.08 },
    { z: -2.6, w: 0.58, h: 0.7, y: 0.12, p: 2.1 },
    { z: -1.6, w: 0.6, h: 0.76, y: 0.14, p: 2.2 },
    { z: -0.4, w: 0.59, h: 0.75, y: 0.15, p: 2.2 },
    { z: 0.9, w: 0.5, h: 0.64, y: 0.18, p: 2.1 },
    { z: 2.1, w: 0.34, h: 0.46, y: 0.3 },
    { z: 3.1, w: 0.19, h: 0.3, y: 0.43 },
    { z: 3.75, w: 0.07, h: 0.14, y: 0.5 },
  ]
  const fuselage = new Mesh(loftFuselage(stations, 32), bodyMat)
  fuselage.castShadow = true
  group.add(fuselage)

  for (const side of [1, -1] as const) {
    const stripe = new Mesh(fuselageStripe(stations, side, 0.2, 0.24), trimMat)
    group.add(stripe)
    const pinstripe = new Mesh(fuselageStripe(stations, side, 0.045, 0.055), goldMat)
    group.add(pinstripe)
    const bellyStripe = new Mesh(fuselageStripe(stations, side, 0.33, 0.06, -3.6, 3.6), trimDarkMat)
    group.add(bellyStripe)
  }

  // Engine cowling accents
  const cowlStripe = new Mesh(fuselageStripe(stations, 1, 0.2, 0.24, -4.55, -3.4), trimDarkMat)
  group.add(cowlStripe)
  const cowlStripeL = new Mesh(fuselageStripe(stations, -1, 0.2, 0.24, -4.55, -3.4), trimDarkMat)
  group.add(cowlStripeL)

  // Registration
  const regR = decalMesh(spec.registration, 1.55, 0.42, '#1b2833', 86)
  regR.position.set(0.588, 0.5, 1.95)
  regR.rotation.y = Math.PI / 2 - 0.06
  group.add(regR)
  const regL = decalMesh(spec.registration, 1.55, 0.42, '#1b2833', 86)
  regL.position.set(-0.588, 0.5, 1.95)
  regL.rotation.y = -Math.PI / 2 + 0.06
  group.add(regL)

  // Exhaust + cowl vent details
  const exhaust = new Mesh(new BoxGeometry(0.12, 0.08, 0.9), darkMat)
  exhaust.position.set(0.32, -0.46, -3.7)
  group.add(exhaust)

  /* ------------------------------------------------------------------ */
  /* Windows                                                             */
  /* ------------------------------------------------------------------ */
  const glassMeshes: Mesh[] = []
  const addSideWindow = (side: 1 | -1, z: number, width: number, height: number) => {
    const geo = roundedWindow(width, height, 0.14)
    const mesh = new Mesh(geo, glassMat)
    mesh.position.set(side * 0.592, 0.42, z)
    mesh.rotation.y = (side * Math.PI) / 2
    group.add(mesh)
    glassMeshes.push(mesh)
    // Window trim frame
    const frame = new Mesh(geo, panelMat)
    frame.scale.set(1.08, 1.12, 1)
    frame.position.set(side * 0.588, 0.42, z)
    frame.rotation.y = (side * Math.PI) / 2
    group.add(frame)
  }
  for (const side of [1, -1] as const) {
    addSideWindow(side, -2.15, 1.0, 0.52)
    addSideWindow(side, -1.05, 0.92, 0.48)
  }
  const windshield = new Mesh(new PlaneGeometry(1.12, 0.62), glassMat)
  windshield.position.set(0, 0.42, -2.9)
  windshield.rotation.x = 0.42
  group.add(windshield)
  glassMeshes.push(windshield)

  /* ------------------------------------------------------------------ */
  /* Wing                                                                */
  /* ------------------------------------------------------------------ */
  const wingY = 0.93
  const wing = new Mesh(
    wingGeometry({
      span: 11,
      rootChord: 1.55 * 0.74,
      tipChord: 1.08 * 0.74,
      thickness: 0.14,
      dihedral: 0.15,
      sweep: 0,
      zOffset: -0.4,
      chordSegments: 16,
      spanSegments: 16,
      tipRound: 0.72,
    }),
    bodyMat,
  )
  wing.position.y = wingY
  wing.castShadow = true
  group.add(wing)

  const wingCenter = new Mesh(new BoxGeometry(1.12, 0.1, 1.35), bodyMat)
  wingCenter.position.set(0, wingY + 0.045, -0.25)
  group.add(wingCenter)

  // Wing leading edge trim strip
  const wingTrim = new Mesh(
    wingGeometry({
      span: 10.96,
      rootChord: 0.12,
      tipChord: 0.1,
      thickness: 0.5,
      dihedral: 0.15,
      sweep: 0,
      zOffset: -0.965,
      chordSegments: 5,
      spanSegments: 14,
      tipRound: 0.8,
    }),
    trimMat,
  )
  wingTrim.position.y = wingY
  group.add(wingTrim)

  // Struts
  for (const side of [1, -1] as const) {
    const strut = strutMesh(
      new Vector3(side * 0.45, -0.18, 0.0),
      new Vector3(side * 2.35, wingY + 0.06, -0.3),
      0.044,
      bodyMat,
    )
    strut.castShadow = true
    group.add(strut)
    // strut fairing cuffs
    const cuff = new Mesh(new BoxGeometry(0.22, 0.11, 0.6), bodyMat)
    cuff.position.set(side * 2.2, wingY + 0.03, -0.3)
    group.add(cuff)
  }

  // Flaps and ailerons
  const flapL = new Group()
  const flapR = new Group()
  const aileronL = new Group()
  const aileronR = new Group()
  const makeSurface = (parent: Group, x: number, y: number, z: number, span: number, chord: number, mat: Material) => {
    const mesh = new Mesh(controlSurfaceGeometry(span, chord, 0.06), mat)
    mesh.castShadow = true
    parent.position.set(x, y, z)
    parent.add(mesh)
  }
  const surfY = wingY + 0.06
  makeSurface(flapL, -1.62, surfY + 0.05, 0.11, 2.05, 0.46, bodyMat)
  makeSurface(flapR, 1.62, surfY + 0.05, 0.11, 2.05, 0.46, bodyMat)
  makeSurface(aileronL, -4.05, surfY + 0.16, 0.02, 2.3, 0.36, bodyMat)
  makeSurface(aileronR, 4.05, surfY + 0.16, 0.02, 2.3, 0.36, bodyMat)
  group.add(flapL, flapR, aileronL, aileronR)

  // Wing tip nav lights + strobes
  const navRed = makeNavLight('#ff3020', -5.52, wingY + 0.2, 0.18)
  const navGreen = makeNavLight('#22ff66', 5.52, wingY + 0.2, 0.18)
  group.add(navRed, navGreen)
  const strobeL = makeNavLight('#ffffff', -5.54, wingY + 0.2, 0.1, 0.045)
  const strobeR = makeNavLight('#ffffff', 5.54, wingY + 0.2, 0.1, 0.045)
  group.add(strobeL, strobeR)

  /* ------------------------------------------------------------------ */
  /* Tail                                                                */
  /* ------------------------------------------------------------------ */
  const stabilizer = new Mesh(
    wingGeometry({
      span: 3.7,
      rootChord: 0.68,
      tipChord: 0.46,
      thickness: 0.1,
      zOffset: 3.3,
      chordSegments: 10,
      spanSegments: 10,
      tipRound: 0.75,
    }),
    bodyMat,
  )
  stabilizer.position.y = 0.58
  stabilizer.castShadow = true
  group.add(stabilizer)

  const finGeo = wingGeometry({
    span: 1.85,
    rootChord: 1.55,
    tipChord: 0.7,
    thickness: 0.09,
    sweep: 0.78,
    zOffset: 3.22,
    chordSegments: 12,
    spanSegments: 10,
    tipRound: 0.62,
  })
  finGeo.rotateZ(Math.PI / 2)
  finGeo.translate(0, 0.56 + 0.925, 0)
  const fin = new Mesh(finGeo, bodyMat)
  fin.castShadow = true
  group.add(fin)

  // Fin stripe
  const finStripeGeo = wingGeometry({
    span: 1.6,
    rootChord: 0.28,
    tipChord: 0.16,
    thickness: 0.5,
    sweep: 0.74,
    zOffset: 3.55,
    chordSegments: 5,
    spanSegments: 8,
    tipRound: 0.7,
  })
  finStripeGeo.rotateZ(Math.PI / 2)
  finStripeGeo.translate(0, 0.56 + 0.9, 0.0)
  const finStripe = new Mesh(finStripeGeo, trimMat)
  group.add(finStripe)

  const elevator = new Group()
  const elevMesh = new Mesh(controlSurfaceGeometry(3.5, 0.42, 0.08), bodyMat)
  elevMesh.castShadow = true
  elevator.add(elevMesh)
  elevator.position.set(0, 0.58, 3.55)
  group.add(elevator)

  const rudder = new Group()
  const rudMesh = new Mesh(controlSurfaceGeometry(1.45, 0.4, 0.08), trimMat)
  rudMesh.rotation.z = Math.PI / 2
  rudMesh.position.set(0, 0.02, 0)
  rudder.add(rudMesh)
  rudder.position.set(0, 1.62, 3.86)
  group.add(rudder)

  const tailLight = makeNavLight('#ffffff', 0, 0.58, 4.0, 0.05)
  group.add(tailLight)
  const beacon = makeNavLight('#ff2a1a', 0, 2.36, 3.15, 0.075)
  group.add(beacon)

  /* ------------------------------------------------------------------ */
  /* Propeller                                                           */
  /* ------------------------------------------------------------------ */
  const propMat = new MeshStandardMaterial({ color: '#1d1f22', roughness: 0.5, metalness: 0.5 })
  const propeller = makePropeller({
    blades: 2,
    bladeLength: 0.95,
    bladeWidth: 0.17,
    pitch: 0.42,
    bladeMat: propMat,
    spinnerColor: '#d9d9d6',
    spinnerRadius: 0.27,
    spinnerLength: 0.52,
  })
  propeller.position.set(0, 0, -4.9)
  group.add(propeller)

  // Propeller blade tips (yellow)
  for (const child of propeller.children) {
    if (child instanceof Group) {
      const tip = new Mesh(
        new BoxGeometry(0.175, 0.14, 0.032),
        new MeshStandardMaterial({ color: '#e8b33c', roughness: 0.5 }),
      )
      tip.position.set(0, 1.92, 0)
      tip.rotation.y = 0.42
      child.add(tip)
    }
  }

  /* ------------------------------------------------------------------ */
  /* Landing gear                                                        */
  /* ------------------------------------------------------------------ */
  const mainWheels: Group[] = []
  for (const side of [1, -1] as const) {
    const leg = strutMesh(
      new Vector3(side * 0.52, -0.32, 0.32),
      new Vector3(side * 1.22, -1.02, 0.5),
      0.045,
      bodyMat,
    )
    leg.castShadow = true
    group.add(leg)
    const wheel = makeWheel(0.24, 0.15)
    wheel.position.set(side * 1.22, -1.08, 0.5)
    group.add(wheel)
    mainWheels.push(wheel)
    const pant = new Mesh(new SphereGeometry(1, 16, 10), bodyMat)
    pant.scale.set(0.17, 0.2, 0.56)
    pant.position.set(side * 1.22, -1.0, 0.5)
    pant.castShadow = true
    group.add(pant)
  }
  const noseStrut = strutMesh(new Vector3(0, -0.38, -1.35), new Vector3(0, -1.04, -1.48), 0.04, metalMat)
  group.add(noseStrut)
  const noseWheel = makeWheel(0.19, 0.12)
  noseWheel.position.set(0, -1.13, -1.48)
  group.add(noseWheel)
  mainWheels.push(noseWheel)
  const nosePant = new Mesh(new SphereGeometry(1, 14, 9), bodyMat)
  nosePant.scale.set(0.13, 0.17, 0.4)
  nosePant.position.set(0, -1.045, -1.48)
  group.add(nosePant)

  /* ------------------------------------------------------------------ */
  /* Cockpit interior (visible from the pilot's seat)                    */
  /* ------------------------------------------------------------------ */
  interior.name = 'cockpit-interior'
  const addInterior = (geo: BufferGeometry, mat: Material, x: number, y: number, z: number) => {
    const mesh = new Mesh(geo, mat)
    mesh.position.set(x, y, z)
    interior.add(mesh)
    return mesh
  }
  addInterior(new BoxGeometry(1.16, 0.06, 2.5), cabinMat, 0, -0.28, -1.2)
  addInterior(new BoxGeometry(1.12, 0.44, 0.18), panelMat, 0, 0.2, -2.36)
  addInterior(new BoxGeometry(1.16, 0.07, 0.46), darkMat, 0, 0.47, -2.33)
  addInterior(new BoxGeometry(1.08, 0.05, 1.5), cabinMat, 0, 0.99, -1.25)
  addInterior(new BoxGeometry(0.06, 0.62, 2.35), cabinMat, 0.62, 0.1, -1.25)
  addInterior(new BoxGeometry(0.06, 0.62, 2.35), cabinMat, -0.62, 0.1, -1.25)
  addInterior(new BoxGeometry(0.16, 0.14, 1.15), cabinMat, 0, -0.17, -1.45)

  // Windshield pillars & top frame
  for (const side of [1, -1] as const) {
    const pillar = strutMesh(
      new Vector3(side * 0.55, 0.44, -2.52),
      new Vector3(side * 0.48, 0.97, -2.12),
      0.042,
      cabinMat,
    )
    pillar.name = 'interior'
    interior.add(pillar)
    // window post between door and rear window
    addInterior(new BoxGeometry(0.07, 0.62, 0.1), cabinMat, side * 0.6, 0.4, -1.58)
    addInterior(new BoxGeometry(0.07, 0.34, 0.9), cabinMat, side * 0.6, 0.07, -2.1)
    // window sill
    addInterior(new BoxGeometry(0.09, 0.08, 2.3), cabinMat, side * 0.6, 0.14, -1.45)
  }
  addInterior(new BoxGeometry(1.06, 0.06, 0.09), cabinMat, 0, 0.97, -2.1)
  // Dashboard lip / compass housing
  addInterior(new BoxGeometry(0.2, 0.12, 0.12), darkMat, 0, 0.52, -2.35)

  // Seats
  for (const side of [1, -1] as const) {
    addInterior(new BoxGeometry(0.46, 0.7, 0.14), cabinMat, side * 0.29, 0.22, 0.18)
    addInterior(new BoxGeometry(0.44, 0.14, 0.5), cabinMat, side * 0.29, -0.14, 0.0)
    addInterior(new BoxGeometry(0.28, 0.16, 0.06), panelMat, side * 0.29, 0.58, 0.2)
  }

  // Yoke
  const yoke = new Group()
  const yokeBar = new Mesh(new BoxGeometry(0.42, 0.045, 0.045), darkMat)
  yoke.add(yokeBar)
  const yokeGripL = new Mesh(new BoxGeometry(0.055, 0.16, 0.055), darkMat)
  yokeGripL.position.set(-0.2, -0.05, 0)
  yoke.add(yokeGripL)
  const yokeGripR = yokeGripL.clone()
  yokeGripR.position.x = 0.2
  yoke.add(yokeGripR)
  const yokeShaft = new Mesh(new BoxGeometry(0.05, 0.05, 0.34), metalMat)
  yokeShaft.position.set(0, 0, -0.19)
  yoke.add(yokeShaft)
  const yokeHub = new Mesh(new TorusGeometry(0.09, 0.025, 8, 16), darkMat)
  yokeHub.position.set(0, 0.005, 0.03)
  yoke.add(yokeHub)
  yoke.position.set(0, 0.17, -2.12)
  interior.add(yoke)

  // Throttle / mixture knobs on panel (visual only — DOM controls are clickable)
  const knobMat = new MeshStandardMaterial({ color: '#161616', roughness: 0.6 })
  const knob1 = new Mesh(new BoxGeometry(0.035, 0.035, 0.12), knobMat)
  knob1.position.set(0.05, 0.0, -2.24)
  interior.add(knob1)
  const knob2 = knob1.clone()
  knob2.position.x = -0.08
  interior.add(knob2)

  group.add(interior)

  /* ------------------------------------------------------------------ */
  /* Camera anchor                                                       */
  /* ------------------------------------------------------------------ */
  const cameraAnchor = new Object3D()
  cameraAnchor.position.set(spec.cockpitEye.x, spec.cockpitEye.y, spec.cockpitEye.z)
  group.add(cameraAnchor)

  // Shadows for all exterior meshes
  group.traverse((obj) => {
    if ((obj as Mesh).isMesh) {
      const mesh = obj as Mesh
      if (mesh.material !== glassMat && !glassMeshes.includes(mesh)) {
        // only the first-level exterior gets shadow casting; skip interior clutter
        if (!interior.getObjectById(mesh.id)) mesh.castShadow = true
      }
    }
  })
  interior.traverse((obj) => {
    const mesh = obj as Mesh
    if (mesh.isMesh) mesh.castShadow = false
  })

  const update = (state: ModelControlState) => {
    propeller.rotation.z = state.propAngle
    aileronR.rotation.x = -state.aileron * 0.32
    aileronL.rotation.x = state.aileron * 0.32
    flapR.rotation.x = state.flap * 0.72
    flapL.rotation.x = state.flap * 0.72
    elevator.rotation.x = -state.elevator * 0.42
    rudder.rotation.y = state.rudder * 0.48
    yoke.rotation.z = -state.aileron * 0.65
    yoke.position.z = -2.12 + state.elevator * 0.09
    // Beacon strobe & nav light pulse
    const pulse = (Math.sin(state.time * 6.2) + 1) / 2
    beacon.scale.setScalar(0.7 + pulse * 0.9)
    const strobeOn = state.time % 1.25 < 0.07 || (state.time % 1.25 > 0.14 && state.time % 1.25 < 0.2)
    strobeL.visible = strobeOn
    strobeR.visible = strobeOn
  }

  const setCockpitMode = (inside: boolean) => {
    glassMat.opacity = inside ? 0.07 : 0.86
    glassMat.depthWrite = !inside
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
