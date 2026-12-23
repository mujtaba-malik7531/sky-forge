import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Shape,
  ShapeGeometry,
  Vector3,
  type Material,
} from 'three'
import { getAircraft } from '../data/aircraft'
import {
  controlSurfaceGeometry,
  decalMesh,
  fuselageStripe,
  loftFuselage,
  stationAt,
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

export function buildBoeing737(): AircraftModel {
  const spec = getAircraft('b737')
  const livery = spec.livery
  const group = new Group()
  const interior = new Group()

  const bodyMat = new MeshStandardMaterial({ color: livery.body, roughness: 0.3, metalness: 0.35 })
  const trimMat = new MeshStandardMaterial({ color: livery.trim, roughness: 0.3, metalness: 0.35, side: DoubleSide })
  const trimDarkMat = new MeshStandardMaterial({ color: livery.trimDark, roughness: 0.35, metalness: 0.35, side: DoubleSide })
  const silverMat = new MeshStandardMaterial({ color: '#b8bcc2', roughness: 0.28, metalness: 0.8 })
  const darkMat = new MeshStandardMaterial({ color: '#15171a', roughness: 0.82, metalness: 0.08 })
  const panelMat = new MeshStandardMaterial({ color: '#1f2227', roughness: 0.72, metalness: 0.15 })
  const cabinMat = new MeshStandardMaterial({ color: livery.interior, roughness: 0.9 })
  const glassMat = new MeshStandardMaterial({
    color: livery.glass,
    roughness: 0.05,
    metalness: 0.9,
    transparent: true,
    opacity: 0.84,
    side: DoubleSide,
    depthWrite: false,
  })

  // Nearly clear glass for the flight-deck panes so the cockpit view stays bright
  const windshieldMat = new MeshStandardMaterial({
    color: '#dcebf4',
    roughness: 0.06,
    metalness: 0.1,
    transparent: true,
    opacity: 0.035,
    side: DoubleSide,
    depthWrite: false,
  })

  /* ------------------------------------------------------------------ */
  /* Fuselage                                                            */
  /* ------------------------------------------------------------------ */
  const stations: FuselageStation[] = [
    { z: -19.8, w: 0.12, h: 0.12, y: 0.72 },
    { z: -19.2, w: 0.72, h: 0.7, y: 0.68 },
    { z: -18.2, w: 1.28, h: 1.25, y: 0.64 },
    { z: -16.6, w: 1.72, h: 1.72, y: 0.6, p: 2.1 },
    { z: -14.4, w: 1.9, h: 1.92, y: 0.58, p: 2.2 },
    { z: -8.0, w: 1.92, h: 1.97, y: 0.56, p: 2.25 },
    { z: 2.0, w: 1.92, h: 1.97, y: 0.56, p: 2.25 },
    { z: 10.0, w: 1.86, h: 1.9, y: 0.64, p: 2.2 },
    { z: 14.5, w: 1.42, h: 1.55, y: 0.95, p: 2.1 },
    { z: 18.0, w: 0.72, h: 0.9, y: 1.6 },
    { z: 20.3, w: 0.14, h: 0.24, y: 2.05 },
  ]
  const fuselage = new Mesh(loftFuselage(stations, 36), bodyMat)
  fuselage.castShadow = true
  group.add(fuselage)

  // Livery: blue belly + cheatline
  for (const side of [1, -1] as const) {
    const stripe = new Mesh(fuselageStripe(stations, side, 0.95, 0.55, -18.3, 19.6), trimMat)
    group.add(stripe)
    const pinstripe = new Mesh(fuselageStripe(stations, side, 0.6, 0.12, -18.3, 19.6), trimDarkMat)
    group.add(pinstripe)
  }
  // Registration
  for (const side of [1, -1] as const) {
    const reg = decalMesh(spec.registration, 4.4, 1.0, '#182c42', 96)
    reg.position.set(side * 1.66, 1.5, 11.5)
    reg.rotation.y = (side * Math.PI) / 2 - side * 0.08
    group.add(reg)
  }

  /* Cabin windows */
  const winGeo = roundedWindow(0.34, 0.46, 0.11)
  for (let z = -12.6; z <= 10.5; z += 1.28) {
    const st = stationAt(stations, z)
    const y = 1.3
    const ratio = Math.min(0.98, Math.abs(y - st.y) / st.h)
    const halfW = st.w * Math.sqrt(Math.max(0, 1 - ratio * ratio)) + 0.02
    for (const side of [1, -1] as const) {
      const mesh = new Mesh(winGeo, glassMat)
      mesh.position.set(side * halfW, y, z)
      mesh.rotation.y = (side * Math.PI) / 2
      group.add(mesh)
    }
  }
  // Cockpit side windows
  for (const side of [1, -1] as const) {
    const cw = new Mesh(roundedWindow(1.05, 0.7, 0.16), windshieldMat)
    cw.position.set(side * 1.56, 1.82, -17.1)
    cw.rotation.y = (side * Math.PI) / 2
    group.add(cw)
    const frame = new Mesh(roundedWindow(1.2, 0.85, 0.18), panelMat)
    frame.position.set(side * 1.54, 1.82, -17.1)
    frame.rotation.y = (side * Math.PI) / 2
    group.add(frame)
  }
  // Front windshields
  for (const side of [1, -1] as const) {
    // Rounded-corner panes, essentially clear (a faint tint only)
    const ws = new Mesh(roundedWindow(1.34, 1.08, 0.22), windshieldMat)
    ws.position.set(side * 0.76, 2.1, -18.35)
    ws.rotation.set(0.32, side * 0.4, 0)
    group.add(ws)
  }

  /* ------------------------------------------------------------------ */
  /* Wings                                                               */
  /* ------------------------------------------------------------------ */
  const wingY = -0.42
  const wing = new Mesh(
    wingGeometry({
      span: 35.8,
      rootChord: 7.1,
      tipChord: 1.85,
      thickness: 0.13,
      dihedral: 0.42,
      sweep: 5.0,
      zOffset: -0.8,
      chordSegments: 18,
      spanSegments: 22,
      tipRound: 0.6,
    }),
    bodyMat,
  )
  wing.position.y = wingY
  wing.castShadow = true
  group.add(wing)

  // Wing root fairing
  const wingRoot = new Mesh(new BoxGeometry(4.3, 0.32, 7.6), bodyMat)
  wingRoot.position.set(0, wingY + 0.14, 1.5)
  group.add(wingRoot)

  // Winglets
  for (const side of [1, -1] as const) {
    const wlGeo = wingGeometry({
      span: 2.5,
      rootChord: 1.8,
      tipChord: 0.65,
      thickness: 0.08,
      sweep: 0.7,
      zOffset: 0,
      chordSegments: 10,
      spanSegments: 8,
      tipRound: 0.6,
    })
    wlGeo.rotateZ(side * (Math.PI / 2))
    const wl = new Mesh(wlGeo, trimMat)
    wl.position.set(side * 17.86, wingY + 0.5, 3.1)
    wl.castShadow = true
    group.add(wl)
  }

  // Flaps, ailerons and spoilers
  const flaps: Group[] = []
  const spoilers: Group[] = []
  for (const side of [1, -1] as const) {
    // inboard flap
    const f1 = new Group()
    const m1 = new Mesh(controlSurfaceGeometry(4.6, 1.05, 0.09), bodyMat)
    f1.add(m1)
    const a1 = 4.6 / 17.9
    f1.position.set(side * 4.4, wingY + 0.42 * a1 + 0.06, -0.8 + 5.0 * a1 + (7.1 - 5.25 * a1) / 2)
    flaps.push(f1)
    group.add(f1)
    // outboard flap
    const f2 = new Group()
    const m2 = new Mesh(controlSurfaceGeometry(3.6, 0.9, 0.09), bodyMat)
    f2.add(m2)
    const a2 = 9.0 / 17.9
    f2.position.set(side * 9.0, wingY + 0.42 * a2 + 0.06, -0.8 + 5.0 * a2 + (7.1 - 5.25 * a2) / 2)
    flaps.push(f2)
    group.add(f2)
    // aileron
    const f3 = new Group()
    const m3 = new Mesh(controlSurfaceGeometry(4.4, 0.72, 0.09), bodyMat)
    f3.add(m3)
    const a3 = 14.3 / 17.9
    f3.position.set(side * 14.3, wingY + 0.42 * a3 + 0.06, -0.8 + 5.0 * a3 + (7.1 - 5.25 * a3) / 2)
    f3.userData.side = side
    f3.userData.aileron = true
    flaps.push(f3)
    group.add(f3)

    // Spoiler panel on top of wing
    const sp = new Group()
    const sm = new Mesh(new BoxGeometry(1.9, 0.06, 2.1), bodyMat)
    sp.add(sm)
    sp.position.set(side * 3.2, wingY + 0.42 * (3.2 / 17.9) + 0.36, 0.75)
    spoilers.push(sp)
    group.add(sp)
  }

  // Nav lights
  group.add(makeNavLight('#ff3020', -17.95, wingY + 0.75, 3.8, 0.12))
  group.add(makeNavLight('#22ff66', 17.95, wingY + 0.75, 3.8, 0.12))
  const beaconTop = makeNavLight('#ff2a1a', 0, 2.65, 0.5, 0.14)
  const beaconBottom = makeNavLight('#ff2a1a', 0, -1.55, 2.5, 0.14)
  group.add(beaconTop, beaconBottom)

  /* ------------------------------------------------------------------ */
  /* Engines                                                             */
  /* ------------------------------------------------------------------ */
  const fans: Group[] = []
  const fanBladeMat = new MeshStandardMaterial({ color: '#3a3f45', roughness: 0.4, metalness: 0.8 })
  for (const side of [1, -1] as const) {
    const eng = new Group()
    eng.position.set(side * 5.9, -1.55, -2.3)
    const nacelle = new Mesh(new CylinderGeometry(0.98, 1.02, 3.9, 28, 1, true), bodyMat)
    nacelle.rotation.x = Math.PI / 2
    nacelle.castShadow = true
    eng.add(nacelle)
    const lip = new Mesh(
      new CylinderGeometry(1.04, 1.0, 0.5, 28, 1, true),
      new MeshStandardMaterial({ color: '#c9ccd1', roughness: 0.25, metalness: 0.9, side: DoubleSide }),
    )
    lip.rotation.x = Math.PI / 2
    lip.position.z = -1.95
    eng.add(lip)
    const intake = new Mesh(new CylinderGeometry(1.02, 0.92, 0.7, 28, 1, true), darkMat)
    intake.rotation.x = Math.PI / 2
    intake.position.z = -1.75
    eng.add(intake)
    const fan = makePropeller({
      blades: 18,
      bladeLength: 0.66,
      bladeWidth: 0.14,
      pitch: 0.5,
      bladeMat: fanBladeMat,
      spinnerColor: '#1a1c1f',
      spinnerRadius: 0.3,
      spinnerLength: 0.7,
    })
    fan.position.z = -1.62
    fan.scale.set(0.95, 0.95, 0.6)
    eng.add(fan)
    fans.push(fan)
    const exhaust = new Mesh(
      new CylinderGeometry(0.62, 0.48, 1.2, 20, 1, true),
      new MeshStandardMaterial({ color: '#5b5e63', roughness: 0.45, metalness: 0.8, side: DoubleSide }),
    )
    exhaust.rotation.x = Math.PI / 2
    exhaust.position.z = 2.35
    eng.add(exhaust)
    const core = new Mesh(new CylinderGeometry(0.45, 0.45, 0.8, 16), darkMat)
    core.rotation.x = Math.PI / 2
    core.position.z = 2.5
    eng.add(core)
    // Pylon
    const pylon = new Mesh(new BoxGeometry(0.38, 0.8, 2.6), bodyMat)
    pylon.position.set(-side * 0.25, 0.7, 0.4)
    pylon.rotation.z = side * 0.1
    eng.add(pylon)
    // Blue nacelle ring
    const ring = new Mesh(new CylinderGeometry(1.0, 1.0, 0.22, 28, 1, true), trimMat)
    ring.rotation.x = Math.PI / 2
    ring.position.z = -0.7
    eng.add(ring)
    group.add(eng)
  }

  /* ------------------------------------------------------------------ */
  /* Tail                                                                */
  /* ------------------------------------------------------------------ */
  const finGeo = wingGeometry({
    span: 8.4,
    rootChord: 5.8,
    tipChord: 2.0,
    thickness: 0.09,
    sweep: 4.2,
    zOffset: 17.2,
    chordSegments: 16,
    spanSegments: 12,
    tipRound: 0.65,
  })
  finGeo.rotateZ(Math.PI / 2)
  finGeo.translate(0, 1.85 + 4.2, 0)
  const fin = new Mesh(finGeo, trimMat)
  fin.castShadow = true
  group.add(fin)

  // Fin leading-edge white accent
  const finCapGeo = wingGeometry({
    span: 8.2,
    rootChord: 0.55,
    tipChord: 0.3,
    thickness: 0.6,
    sweep: 4.15,
    zOffset: 14.5,
    chordSegments: 6,
    spanSegments: 10,
    tipRound: 0.8,
  })
  finCapGeo.rotateZ(Math.PI / 2)
  finCapGeo.translate(0, 1.95 + 4.1, 0)
  const finCap = new Mesh(finCapGeo, bodyMat)
  group.add(finCap)

  const stab = new Mesh(
    wingGeometry({
      span: 12.6,
      rootChord: 3.3,
      tipChord: 1.25,
      thickness: 0.11,
      dihedral: 0.42,
      sweep: 2.5,
      zOffset: 19.0,
      chordSegments: 12,
      spanSegments: 14,
      tipRound: 0.6,
    }),
    bodyMat,
  )
  stab.position.y = 4.75
  stab.castShadow = true
  group.add(stab)

  const elevatorL = new Group()
  const elevatorR = new Group()
  for (const [grp, side] of [
    [elevatorL, -1],
    [elevatorR, 1],
  ] as [Group, number][]) {
    const mesh = new Mesh(controlSurfaceGeometry(5.2, 0.95, 0.09), bodyMat)
    grp.add(mesh)
    grp.position.set(side * 3.6, 4.75 + 0.1, 20.2)
    group.add(grp)
  }

  const rudder = new Group()
  const rudMesh = new Mesh(controlSurfaceGeometry(5.6, 1.5, 0.08), trimDarkMat)
  rudMesh.rotation.z = Math.PI / 2
  rudder.add(rudMesh)
  rudder.position.set(0, 4.4, 21.25)
  group.add(rudder)

  /* ------------------------------------------------------------------ */
  /* Landing gear                                                        */
  /* ------------------------------------------------------------------ */
  const gearNose = new Group()
  const noseStrut = strutMesh(new Vector3(0, 0.6, 0), new Vector3(0, -2.65, 0), 0.11, silverMat, 12)
  gearNose.add(noseStrut)
  for (const side of [1, -1] as const) {
    const w = makeWheel(0.42, 0.26)
    w.position.set(side * 0.34, -3.05, 0)
    gearNose.add(w)
  }
  const noseBay = new Mesh(new BoxGeometry(0.9, 0.7, 2.2), darkMat)
  noseBay.position.set(0, 0.0, 0.1)
  gearNose.add(noseBay)
  gearNose.position.set(0, -0.13, -13.6)
  group.add(gearNose)

  const gearMains: Group[] = []
  for (const side of [1, -1] as const) {
    const gear = new Group()
    const leg = strutMesh(new Vector3(0, 0, 0), new Vector3(side * 0.75, -2.55, 0), 0.14, silverMat, 12)
    gear.add(leg)
    const axle = new Mesh(new CylinderGeometry(0.09, 0.09, 1.35, 10), silverMat)
    axle.rotation.z = Math.PI / 2
    axle.position.set(side * 0.75, -2.58, 0)
    gear.add(axle)
    for (const off of [-0.5, 0.5]) {
      const w = makeWheel(0.62, 0.38)
      w.position.set(side * 0.75 + off, -2.98, 0)
      gear.add(w)
    }
    const door = new Mesh(new BoxGeometry(0.08, 1.6, 2.0), bodyMat)
    door.position.set(side * 0.62, -0.8, 0.15)
    gear.add(door)
    gear.position.set(side * 4.35, 0.0, 3.4)
    group.add(gear)
    gearMains.push(gear)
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
  addInterior(new BoxGeometry(3.0, 0.1, 6.0), cabinMat, 0, -0.35, -13.5)
  addInterior(new BoxGeometry(3.1, 0.9, 0.3), panelMat, 0, 1.2, -16.35)
  addInterior(new BoxGeometry(3.2, 0.14, 1.0), new MeshStandardMaterial({ color: '#30353d', roughness: 0.86, metalness: 0.05 }), 0, 1.72, -16.1)
  addInterior(new BoxGeometry(2.2, 0.34, 0.25), panelMat, 0, 2.64, -15.2) // overhead panel (above the eye line)
  addInterior(new BoxGeometry(0.9, 0.7, 2.4), cabinMat, 0, 0.2, -14.6) // pedestal
  addInterior(new BoxGeometry(3.0, 0.08, 5.5), cabinMat, 0, 2.9, -13.5)
  addInterior(new BoxGeometry(0.08, 2.5, 5.8), cabinMat, 1.52, 1.4, -13.6)
  addInterior(new BoxGeometry(0.08, 2.5, 5.8), cabinMat, -1.52, 1.4, -13.6)
  // Window frames
  for (const side of [1, -1] as const) {
    interior.add(
      strutMesh(new Vector3(side * 1.5, 1.75, -16.9), new Vector3(side * 1.25, 2.5, -16.2), 0.07, cabinMat),
    )
    interior.add(
      strutMesh(new Vector3(side * 1.5, 1.75, -16.3), new Vector3(side * 1.4, 2.55, -15.1), 0.06, cabinMat),
    )
  }
  addInterior(new BoxGeometry(2.7, 0.1, 0.12), cabinMat, 0, 2.76, -16.05)

  // Yokes
  const yokes: Group[] = []
  for (const side of [1, -1] as const) {
    const yoke = new Group()
    const col = new Mesh(new CylinderGeometry(0.05, 0.05, 0.7, 8), darkMat)
    col.rotation.x = Math.PI / 2
    col.position.z = -0.35
    yoke.add(col)
    const hub = new Mesh(new BoxGeometry(0.44, 0.3, 0.09), darkMat)
    yoke.add(hub)
    for (const s of [1, -1]) {
      const horn = new Mesh(new BoxGeometry(0.07, 0.34, 0.1), darkMat)
      horn.position.set(s * 0.23, 0.12, 0.02)
      horn.rotation.z = -s * 0.25
      yoke.add(horn)
    }
    yoke.position.set(side * 0.68, 1.32, -15.7)
    interior.add(yoke)
    yokes.push(yoke)
  }

  // Seats
  for (const side of [1, -1] as const) {
    addInterior(new BoxGeometry(0.75, 1.5, 0.22), cabinMat, side * 0.68, 1.25, -13.4)
    addInterior(new BoxGeometry(0.75, 0.25, 0.8), cabinMat, side * 0.68, 0.6, -13.8)
  }

  // Throttle levers
  for (const side of [1, -1] as const) {
    const lever = new Mesh(new BoxGeometry(0.07, 0.5, 0.07), darkMat)
    lever.position.set(side * 0.14, 1.05, -15.0)
    interior.add(lever)
  }

  group.add(interior)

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
    for (const f of fans) f.rotation.z = state.propAngle
    for (const f of flaps) {
      if (f.userData.aileron) {
        const side = f.userData.side as number
        f.rotation.x = state.aileron * 0.32 * side
      } else {
        f.rotation.x = state.flap * 0.62
      }
    }
    elevatorL.rotation.x = -state.elevator * 0.36
    elevatorR.rotation.x = -state.elevator * 0.36
    rudder.rotation.y = state.rudder * 0.38
    for (const sp of spoilers) sp.rotation.x = -state.airbrakeVisual * 0.7
    for (const yoke of yokes) {
      yoke.rotation.z = -state.aileron * 0.55
      yoke.position.z = -15.7 + state.elevator * 0.16
    }
    // Retractable gear
    const g = state.gear
    gearNose.position.y = -0.13 + (1 - g) * 2.1
    gearNose.visible = g > 0.03
    for (const gm of gearMains) {
      gm.position.y = 0.0 + (1 - g) * 2.2
      gm.visible = g > 0.03
    }
    // Beacons
    const blink = state.time % 1.1 < 0.12
    beaconTop.visible = blink
    beaconBottom.visible = blink
  }

  const setCockpitMode = (inside: boolean) => {
    glassMat.opacity = inside ? 0.08 : 0.84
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
