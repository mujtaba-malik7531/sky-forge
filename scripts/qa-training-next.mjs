import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const PLAN = JSON.stringify({ aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 8, mode: 'training', taskId: 'training-takeoff' })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'],
})
const context = await browser.newContext({ viewport: { width: 1280, height: 700 }, deviceScaleFactor: 1 })
await context.addInitScript((p) => {
  localStorage.setItem('skyforge.plan.v1', p)
  localStorage.setItem('skyforge.settings.v1', JSON.stringify({ quality: 'low', adaptiveResolution: false, masterVolume: 0, engineVolume: 0, windVolume: 0, warningVolume: 0 }))
}, PLAN)
const page = await context.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.log('[console error]', m.text().slice(0, 240)) } })
page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message.slice(0, 240)) })

const state = () =>
  page.evaluate(() => {
    const sim = window.__skyforgeSim
    if (!sim) return null
    const s = sim.getSnapshot()
    const ts = sim.getTaskState()
    return {
      ias: +s.ias.toFixed(1), agl: +s.agl.toFixed(0), vs: +s.vs.toFixed(0), pitch: +s.pitch.toFixed(1), onGround: s.onGround, crashed: s.crashed,
      paused: sim.physicsPaused, pauseReason: sim.pauseReason, fps: +sim.fps.toFixed(1),
      task: ts ? { step: ts.activeStep, steps: ts.steps.map((x) => `${x.done ? 'x' : x.active ? '>' : ' '} ${x.label}`), completed: ts.completed, passed: ts.passed, result: ts.resultText, stars: ts.stars } : null,
    }
  })

const teleport = (o) =>
  page.evaluate((o) => {
    const sim = window.__skyforgeSim
    const p = sim.physics
    const rw = sim.world.airportBuild.runway
    const h = (rw.heading * Math.PI) / 180
    const fx = Math.sin(h), fz = -Math.cos(h)
    const rx = Math.cos(h), rz = Math.sin(h)
    const x = rw.center.x + fx * o.along + rx * (o.across ?? 0)
    const z = rw.center.z + fz * o.along + rz * (o.across ?? 0)
    const gh = sim.world.groundHeight(x, z)
    p.position.set(x, gh + o.aglFt * 0.3048 + sim.spec.gearHeight, z)
    const sp = o.speedKt * 0.514444
    p.velocity.set(fx * sp, o.vsFpm * 0.00508, fz * sp)
    const pitch = ((o.pitchDeg ?? 0) * Math.PI) / 180
    const q = new p.quaternion.constructor().setFromAxisAngle(p.position.clone().set(0, 1, 0), -h)
    const qp = new p.quaternion.constructor().setFromAxisAngle(p.position.clone().set(1, 0, 0), pitch)
    p.quaternion.copy(q).multiply(qp)
    p.angularVelocity.set(0, 0, 0)
    p.onGround = false
    p.wasOnGround = false
    sim.gearDown = true
    if (o.flapIndex !== undefined) sim.flapIndex = o.flapIndex
    if (o.throttle !== undefined) sim.input.setThrottle(o.throttle)
  }, o)

await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
await page.locator('.topbar-fly').click()
await page.waitForTimeout(500)
await page.locator('.topbar-fly').click()
await page.waitForSelector('.sim-ui', { timeout: 20000 })
await page.waitForTimeout(3500)

let s = await state()
console.log('spawn', JSON.stringify(s))
await page.screenshot({ path: `${OUT}/training-takeoff-01-spawn.png` })

/* Step 0 — full throttle and roll above 25 kt */
await teleport({ along: -500, across: 0, aglFt: 6, speedKt: 48, vsFpm: 0, throttle: 1.0, pitchDeg: 0 })
await page.waitForTimeout(1300)
s = await state()
console.log('step0', JSON.stringify({ ias: s.ias, throttle: s.task?.step, steps: s.task.steps }))

/* Step 1 — rotate at 52+ kt with >3.5 deg pitch */
await teleport({ along: -350, across: 0, aglFt: 40, speedKt: 60, vsFpm: 320, throttle: 1.0, pitchDeg: 7 })
await page.waitForTimeout(1300)
s = await state()
console.log('step1', JSON.stringify({ ias: s.ias, pitch: s.pitch, step: s.task.step, steps: s.task.steps }))

/* Step 2 — positive climb above 150 ft AGL */
await teleport({ along: -100, across: 0, aglFt: 220, speedKt: 72, vsFpm: 520, throttle: 0.95, pitchDeg: 8 })
await page.waitForTimeout(1400)
s = await state()
console.log('step2', JSON.stringify({ agl: s.agl, vs: s.vs, step: s.task.step, steps: s.task.steps }))

/* Step 3 — level off and hold ~1,000 ft for two seconds */
await teleport({ along: 600, across: 0, aglFt: 965, speedKt: 82, vsFpm: 30, throttle: 0.7, pitchDeg: 2, flapIndex: 0 })
const t0 = Date.now()
while (Date.now() - t0 < 45000) {
  await page.waitForTimeout(700)
  s = await state()
  if (s.task?.completed || s.crashed) break
}
await page.waitForTimeout(2200)
s = await state()
console.log('level', JSON.stringify({ ms: Date.now() - t0, ...s }))
await page.screenshot({ path: `${OUT}/training-takeoff-02-debrief.png` })

let debrief = await page.evaluate(() => ({
  debrief: !!document.querySelector('.debrief-card'),
  eyebrow: document.querySelector('.debrief-card .eyebrow')?.textContent?.trim(),
  title: document.querySelector('.debrief-card h2')?.textContent?.trim(),
  result: document.querySelector('.debrief-result')?.textContent?.trim(),
  pass: document.querySelector('.debrief-result')?.classList.contains('is-pass'),
  starsOn: document.querySelectorAll('.debrief-stars .star-on').length,
  buttons: [...document.querySelectorAll('.debrief-actions button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()),
  taskNext: document.querySelector('.task-next')?.textContent?.trim() ?? null,
}))
console.log('debrief', JSON.stringify(debrief))

/* Next lesson */
if (debrief.buttons.some((b) => b.startsWith('Next lesson'))) {
  await page.locator('.debrief-actions button', { hasText: /Next lesson/ }).first().click()
  await page.waitForSelector('.sim-ui', { timeout: 20000 })
  await page.waitForTimeout(3500)
  s = await state()
  const hud = await page.evaluate(() => ({
    title: document.querySelector('.task-hud-head strong')?.textContent?.trim(),
    steps: [...document.querySelectorAll('.task-steps li')].map((l) => l.textContent.replace(/\s+/g, ' ').trim()),
    status: document.querySelector('.sim-status')?.innerText.replace(/\n+/g, ' | '),
    plan: JSON.parse(localStorage.getItem('skyforge.plan.v1') || '{}'),
    records: localStorage.getItem('skyforge.records.v1'),
  }))
  console.log('next lesson', JSON.stringify({ ...s, hud }))
  await page.screenshot({ path: `${OUT}/training-takeoff-03-next-lesson.png` })
}

console.log('errors', errors.length, errors.join(' || ').slice(0, 500))
await browser.close()
