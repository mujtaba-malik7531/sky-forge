// Deterministic, render-independent flight-model regression test.
// Steps FlightPhysics directly inside the page (no reliance on slow headless rendering).
import { chromium } from 'playwright-core'

const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'],
})
const context = await browser.newContext({ viewport: { width: 800, height: 450 }, deviceScaleFactor: 1 })
await context.addInitScript(() => {
  localStorage.setItem('skyforge.plan.v1', JSON.stringify({ aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 13.5, mode: 'free', taskId: null }))
  localStorage.setItem('skyforge.settings.v1', JSON.stringify({ quality: 'low', adaptiveResolution: false, masterVolume: 0, engineVolume: 0, environmentVolume: 0, cockpitVolume: 0, effectsVolume: 0, warningVolume: 0 }))
})
const page = await context.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 240)) })
page.on('pageerror', (e) => errors.push(e.message.slice(0, 240)))
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
await page.locator('.topbar-fly').click()
await page.waitForTimeout(300)
await page.locator('.topbar-fly').click()
await page.waitForSelector('.sim-ui', { timeout: 20000 })
await page.waitForTimeout(1500)

const result = await page.evaluate(() => {
  const sim = window.__skyforgeSim
  // Pause the live loop and drive the physics explicitly.
  sim.physicsPaused = true
  const p = sim.physics
  const env = sim.env
  const rw = sim.world.airportBuild.runway
  const dt = 1 / 120
  const baseInputs = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: false, parkingBrake: false, flaps: 0, gear: 1, airbrake: 0, engineOn: true }
  const step = (n, fn) => {
    for (let i = 0; i < n; i++) {
      const inp = { ...baseInputs, ...(fn ? fn(i) : {}) }
      p.update(dt, env, inp)
    }
  }
  const out = {}
  env.wind.set(0, 0, 0)
  env.turbulence = 0

  // ---- Idle stability: 4 s at rest ----
  const spawn = sim.world.airportBuild.spawn
  const gy = sim.world.groundHeight(spawn.x, spawn.z)
  p.reset(spawn.clone().setY(gy + p.spec.gearHeight), rw.heading, 0, true, false, false)
  const start = p.position.clone()
  step(480, (i) => {
    return { throttle: 0 }
  })
  out.idle = {
    moved: +p.position.distanceTo(start).toFixed(5),
    speed: +p.velocity.length().toFixed(5),
    maxW: +p.angularVelocity.length().toFixed(5),
    onGround: p.onGround,
    yError: +(p.position.y - (sim.world.groundHeight(p.position.x, p.position.z) + p.spec.gearHeight)).toFixed(6),
  }

  // ---- Takeoff roll + rotation + climb (C172, no flaps, sea-level airport) ----
  p.reset(spawn.clone().setY(gy + p.spec.gearHeight), rw.heading, 0, true, false, false)
  // Advance throttle smoothly over 1 s.
  let liftT = null
  let takeoffEvents = 0
  let maxIas = 0
  let maxAlt = 0
  let neverNaN = true
  let stallSeen = false
  p.consumeTakeoffEvent()
  for (let i = 0; i < 120 * 75; i++) {
    const t = i * dt
    const speedMs = p.velocity.length()
    const thr = Math.min(1, t / 0.8)
    const pitch = p.onGround ? (speedMs > p.spec.rotationSpeed * 0.514444 ? 0.42 : 0.05) : 0.22
    p.update(dt, env, { ...baseInputs, throttle: thr, pitch, flaps: 0.34, yaw: 0 })
    if (p.consumeTakeoffEvent()) takeoffEvents++
    if (liftT === null && !p.onGround) liftT = t
    const s = p.snapshot(env)
    maxIas = Math.max(maxIas, s.ias)
    maxAlt = Math.max(maxAlt, s.altitude)
    if (s.stall) stallSeen = true
    if (!Number.isFinite(p.position.x + p.position.y + p.position.z + p.velocity.x)) neverNaN = false
    if (s.crashed) break
  }
  const sT = p.snapshot(env)
  out.takeoff = {
    liftT: liftT === null ? null : +liftT.toFixed(2),
    takeoffEvents,
    iasEnd: +sT.ias.toFixed(1),
    altGainFt: +(sT.altitude - rw.elevation * 3.28084).toFixed(0),
    vsFpm: +sT.vs.toFixed(0),
    pitch: +sT.pitch.toFixed(1),
    alpha: +sT.alpha.toFixed(1),
    stallSeen,
    crashed: sT.crashed,
    crashReason: p.crashReason,
    neverNaN,
    aglFt: +sT.agl.toFixed(0),
  }

  // ---- Cruise stability: trimmed-ish, 1x sim speed at altitude (737-like check via c172) ----
  {
    const altM = 1800
    const hdg = rw.heading
    const h = (hdg * Math.PI) / 180
    const fwd = { x: Math.sin(h), z: -Math.cos(h) }
    p.reset(new p.position.constructor(fwd.x * 4000, altM, fwd.z * 4000), hdg, 62, true, true, false)
    p.throttle = 0.62
    p.flapPosition = 0
    p.setControls({ ...baseInputs, throttle: 0.62, engineOn: true })
    const startAlt = p.position.y
    let maxAbsRoll = 0
    for (let i = 0; i < 120 * 30; i++) {
      p.update(dt, env, { ...baseInputs, throttle: 0.62, pitch: 0.02, gear: 0 })
      const s = p.snapshot(env)
      maxAbsRoll = Math.max(maxAbsRoll, Math.abs(s.roll))
    }
    const s = p.snapshot(env)
    out.cruise = {
      ias: +s.ias.toFixed(1),
      altChangeFt: +((p.position.y - startAlt) * 3.28084).toFixed(0),
      bank: +s.roll.toFixed(2),
      maxAbsRoll: +maxAbsRoll.toFixed(2),
      alpha: +s.alpha.toFixed(1),
      crashed: s.crashed,
      onGround: s.onGround,
      x: +p.position.x.toFixed(0),
      z: +p.position.z.toFixed(0),
    }
  }

  // ---- Touchdown report ----
  {
    const altM = sim.world.airport.elevation
    const h = (rw.heading * Math.PI) / 180
    const zt = rw.length / 2 - 40
    const tx = -zt * Math.sin(h)
    const tz = zt * Math.cos(h)
    const agl = 2.0
    const speed = 32
    p.reset(new p.position.constructor(tx, altM + agl + p.spec.gearHeight + 1, tz), rw.heading, speed, true, true, false)
    p.velocity.set(Math.sin(h) * speed, -1.4, -Math.cos(h) * speed)
    p.gearPosition = 1
    p.gearTarget = 1
    p.flapPosition = 0.34
    p.flapTarget = 0.34
    let landed = null
    for (let i = 0; i < 120 * 12; i++) {
      // Hold pitch near 0 using elevator; keep idle throttle for flare.
      const pitch = p.getPitch()
      const pitchCmd = Math.max(-0.4, Math.min(0.4, (0.04 - pitch) * 2.2 - p.angularVelocity.x * 0.3))
      p.update(dt, env, { ...baseInputs, pitch: pitchCmd, flaps: 0.34, gear: 1 })
      const l = p.consumeLanding()
      if (l) { landed = l; break }
    }
    out.landing = landed
      ? { sink: +landed.sinkRate.toFixed(2), bank: +landed.bank.toFixed(2), score: landed.score, grade: landed.grade, runway: landed.runway, speed: +landed.speed.toFixed(1) }
      : { error: 'no landing report', onGround: p.onGround, crashed: p.crashed, reason: p.crashReason, y: p.position.y, gh: sim.world.groundHeight(p.position.x, p.position.z) }
    out.landingAfter = { onGround: p.onGround, crashed: p.crashed, damage: +p.damage.toFixed(2) }
  }

  // ---- High-speed dive into terrain: must crash on contact, never record a soft landing ----
  {
    const altM = sim.world.airport.elevation
    const h = (rw.heading * Math.PI) / 180
    p.reset(new p.position.constructor(-1000, altM + 230, -800), rw.heading, 85 * 0.514444, true, true, false)
    p.velocity.set(Math.sin(h) * 30, -48, -Math.cos(h) * 30)
    p.quaternion.setFromAxisAngle(new p.position.constructor(0, 1, 0), -h)
    p.angularVelocity.set(-0.2, 0, 0)
    let crashAt = null
    let fakeLanding = false
    for (let i = 0; i < 120 * 12; i++) {
      p.update(dt, env, { ...baseInputs, throttle: 0.4, gear: 1 })
      const l = p.consumeLanding()
      if (l && l.score > 50) fakeLanding = true
      if (p.crashed) { crashAt = +(i * dt).toFixed(2); break }
    }
    out.dive = { crashed: p.crashed, reason: p.crashReason, crashAt, fakeLanding }
  }

  // ---- Determinism: identical scenario twice ----
  const run = () => {
    const altM = 600
    p.reset(new p.position.constructor(1234, altM, -4321), 140, 45, true, true, false)
    p.flapPosition = 0.2
    for (let i = 0; i < 600; i++) p.update(dt, env, { ...baseInputs, throttle: 0.7, pitch: 0.08, roll: Math.sin(i * 0.01) * 0.15, gear: 0, flaps: 0.2 })
    return [p.position.x, p.position.y, p.position.z, p.quaternion.x, p.quaternion.y, p.quaternion.z, p.quaternion.w]
  }
  const r1 = run()
  const r2 = run()
  out.determinism = { identical: r1.every((v, i) => v === r2[i]), final: r1.map((v) => +v.toFixed(4)) }

  // ---- Ground continuity: cross runway edge & centerline; sea-level floor ----
  {
    const elems = []
    const h = (rw.heading * Math.PI) / 180
    const acrossDir = { x: Math.cos(h), z: Math.sin(h) }
    let prev = null
    let maxStep = 0
    for (let d = -rw.width / 2 - 20; d <= 140; d += 0.1) {
      const x = acrossDir.x * d
      const z = acrossDir.z * d
      const g = sim.world.groundHeight(x, z)
      if (prev !== null) maxStep = Math.max(maxStep, Math.abs(g - prev))
      prev = g
      if (elems.length < 1) elems.push(g)
    }
    let prev2 = null
    let maxStepAlong = 0
    for (let a = rw.length / 2 - 20; a <= rw.length / 2 + 20; a += 0.1) {
      const x = Math.sin(h) * a
      const z = -Math.cos(h) * a
      const g = sim.world.groundHeight(x, z)
      if (prev2 !== null) maxStepAlong = Math.max(maxStepAlong, Math.abs(g - prev2))
      prev2 = g
    }
    const runwayCenterH = sim.world.groundHeight(0, 0)
    out.ground = {
      maxStepAcrossPer10cm: +maxStep.toFixed(4),
      maxStepAlongPer10cm: +maxStepAlong.toFixed(4),
      runwayCenterH: +runwayCenterH.toFixed(3),
      expectedRunwayH: +(sim.world.airport.elevation + 0.2).toFixed(3),
      seaLevel: sim.world.airport.seaLevel,
      farOceanH: +sim.world.groundHeight(-25000, 25000).toFixed(2),
    }
  }

  return out
})
console.log(JSON.stringify(result, null, 2))
if (errors.length) console.log('ERRORS:', errors.join(' | '))
await browser.close()
