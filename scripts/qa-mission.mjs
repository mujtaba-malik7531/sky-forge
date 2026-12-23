import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const PLAN = JSON.stringify({ aircraftId: 'c172', airportId: 'VAID', weatherId: 'partly', hour: 9, mode: 'mission', taskId: 'mission-malwa' })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'],
})
const context = await browser.newContext({ viewport: { width: 1024, height: 560 }, deviceScaleFactor: 1 })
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
      ias: +s.ias.toFixed(1), agl: +s.agl.toFixed(0), vs: +s.vs.toFixed(0), onGround: s.onGround, crashed: s.crashed,
      paused: sim.physicsPaused, pauseReason: sim.pauseReason, fps: +sim.fps.toFixed(1),
      task: ts ? { step: ts.activeStep, steps: ts.steps.map((x) => `${x.done ? 'x' : x.active ? '>' : ' '} ${x.label}`), completed: ts.completed, passed: ts.passed, result: ts.resultText, stars: ts.stars, wp: ts.waypoint?.label ?? null, landing: ts.landing } : null,
    }
  })

// Teleport helper: along = metres along departure direction from runway centre, across = metres right of centreline.
// For the landing direction, negative `along` is inside the runway (threshold is at -(length/2 - 40)).
const teleport = (o) =>
  page.evaluate((o) => {
    const sim = window.__skyforgeSim
    const p = sim.physics
    const rw = sim.world.airportBuild.runway
    const h = (rw.heading * Math.PI) / 180
    const fx = Math.sin(h), fz = -Math.cos(h)
    const rx = Math.cos(h), rz = Math.sin(h)
    const x = rw.center.x + fx * o.along + rx * o.across
    const z = rw.center.z + fz * o.along + rz * o.across
    const gh = sim.world.groundHeight(x, z)
    p.position.set(x, gh + o.aglFt * 0.3048 + sim.spec.gearHeight, z)
    const sp = o.speedKt * 0.514444
    p.velocity.set(fx * sp, o.vsFpm * 0.00508, fz * sp)
    p.quaternion.setFromAxisAngle(p.position.clone().set(0, 1, 0), -h)
    p.angularVelocity.set(0, 0, 0)
    p.onGround = false
    p.wasOnGround = false
    sim.gearDown = true
    if (o.flapIndex !== undefined) sim.flapIndex = o.flapIndex
    if (o.throttle !== undefined) sim.input.setThrottle(o.throttle)
    return { x: +x.toFixed(1), z: +z.toFixed(1), y: +p.position.y.toFixed(1) }
  }, o)

await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const plan = await page.evaluate(() => JSON.parse(localStorage.getItem('skyforge.plan.v1') || '{}'))
console.log('plan', JSON.stringify(plan))
await page.locator('.topbar-fly').click()
await page.waitForTimeout(500)
await page.locator('.topbar-fly').click()
await page.waitForSelector('.sim-ui', { timeout: 20000 })
await page.waitForTimeout(3500)

let s = await state()
console.log('spawn', JSON.stringify({ ias: s.ias, agl: s.agl, fps: s.fps, task: s.task.steps, step: s.task.step, wp: s.task.wp }))
const hudTitle = await page.evaluate(() => document.querySelector('.task-hud-head strong')?.textContent?.trim())
console.log('task hud title:', hudTitle)
await page.screenshot({ path: `${OUT}/mission-01-spawn.png` })

/* 1. Take off: airborne above 80 ft AGL */
await teleport({ along: -300, across: 0, aglFt: 120, speedKt: 72, vsFpm: 400, throttle: 0.75, flapIndex: 0 })
await page.waitForTimeout(1800)
s = await state()
console.log('after takeoff', JSON.stringify({ agl: s.agl, step: s.task.step, steps: s.task.steps }))

/* 2. Climb: 3,800 ft AGL (target 4,000 - 300) */
await teleport({ along: 800, across: 0, aglFt: 3800, speedKt: 88, vsFpm: 200, throttle: 0.7, flapIndex: 0 })
await page.waitForTimeout(1800)
s = await state()
console.log('after climb', JSON.stringify({ agl: s.agl, step: s.task.step, steps: s.task.steps, wp: s.task.wp }))
await page.screenshot({ path: `${OUT}/mission-02-climb-guidance.png` })

/* 3. Track toward ALPHA: place 2,000 m short of the waypoint at 4,000 ft, verify guidance arrow, then enter the waypoint */
await teleport({ along: 4500, across: 0, aglFt: 4000, speedKt: 95, vsFpm: 0, throttle: 0.7 })
await page.waitForTimeout(1200)
s = await state()
const guidance = await page.evaluate(() => ({
  text: document.querySelector('.task-hud-wp')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
  arrow: !!document.querySelector('.task-hud .wp-arrow, .task-hud svg'),
  minimap: !!document.querySelector('.minimap-svg'),
}))
console.log('guidance', JSON.stringify(guidance), 'step', s.task.step, 'wp', s.task.wp)
const wp = await page.evaluate(() => window.__skyforgeSim.getTaskState().waypoint)
console.log('waypoint target', JSON.stringify(wp))

await teleport({ along: 6400, across: 0, aglFt: 4000, speedKt: 95, vsFpm: 0, throttle: 0.7 })
await page.waitForTimeout(1800)
s = await state()
console.log('after waypoint', JSON.stringify({ step: s.task.step, steps: s.task.steps, wp: s.task.wp }))

/* 4. Return and land: short final, 90 m before the threshold, 5 m AGL, 60 kt, -220 fpm */
const zt = await page.evaluate(() => window.__skyforgeSim.world.airportBuild.runway.length / 2 - 40)
const flyApproach = async (beforeM, aglFt, vsFpm) => {
  await teleport({ along: -(zt + beforeM), across: 0, aglFt, speedKt: 60, vsFpm, throttle: 0.12, flapIndex: 2 })
  const td0 = Date.now()
  while (Date.now() - td0 < 90000) {
    await page.waitForTimeout(700)
    s = await state()
    if (s.onGround || s.crashed || s.task?.completed) break
  }
  s = await state()
  console.log('touchdown', JSON.stringify({ ms: Date.now() - td0, ias: s.ias, agl: s.agl, onGround: s.onGround, crashed: s.crashed, step: s.task.step, completed: s.task.completed, passed: s.task.passed, result: s.task.result, stars: s.task.stars, landing: s.task.landing }))
  return s
}

// First attempt is deliberately short of the threshold to exercise the failure path.
await flyApproach(110, 7, -260)
await page.waitForTimeout(1800)
s = await state()
await page.screenshot({ path: `${OUT}/mission-03-offrunway.png` })
let overlays = await page.evaluate(() => ({
  debrief: !!document.querySelector('.debrief-card'),
  result: document.querySelector('.debrief-result')?.textContent?.trim(),
  resultPass: document.querySelector('.debrief-result')?.classList.contains('is-pass'),
  starsOn: document.querySelectorAll('.debrief-stars .star-on').length,
  runway: [...document.querySelectorAll('.debrief-stats > div')].find((d) => d.querySelector('span')?.textContent === 'Runway')?.querySelector('b')?.textContent,
  buttons: [...document.querySelectorAll('.debrief-actions button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()),
}))
console.log('fail debrief', JSON.stringify(overlays))

/* 4b. "Fly again" should clear the debrief and restart the mission from the runway */
await page.locator('.debrief-actions button', { hasText: /Fly again/ }).first().click()
await page.waitForTimeout(1800)
s = await state()
overlays = await page.evaluate(() => ({ debrief: !!document.querySelector('.debrief-card'), crash: !!document.querySelector('.crash-card') }))
console.log('after fly again', JSON.stringify({ paused: s.paused, pauseReason: s.pauseReason, ias: s.ias, onGround: s.onGround, step: s.task.step, steps: s.task.steps, overlays }))
await page.screenshot({ path: `${OUT}/mission-04-restarted.png` })

/* 5. Redo the route quickly and land inside the runway */
await teleport({ along: -300, across: 0, aglFt: 120, speedKt: 72, vsFpm: 400, throttle: 0.75, flapIndex: 0 })
await page.waitForTimeout(1500)
await teleport({ along: 800, across: 0, aglFt: 3800, speedKt: 88, vsFpm: 200, throttle: 0.7, flapIndex: 0 })
await page.waitForTimeout(1500)
await teleport({ along: 6400, across: 0, aglFt: 4000, speedKt: 95, vsFpm: 0, throttle: 0.7 })
await page.waitForTimeout(1500)
s = await state()
console.log('second pass steps', JSON.stringify({ step: s.task.step, steps: s.task.steps }))
await flyApproach(30, 3, -120)
await page.waitForTimeout(2600)
s = await state()
await page.screenshot({ path: `${OUT}/mission-05-pass-debrief.png` })

overlays = await page.evaluate(() => ({
  debrief: !!document.querySelector('.debrief-card'),
  eyebrow: document.querySelector('.debrief-card .eyebrow')?.textContent?.trim(),
  title: document.querySelector('.debrief-card h2')?.textContent?.trim(),
  result: document.querySelector('.debrief-result')?.textContent?.trim(),
  resultPass: document.querySelector('.debrief-result')?.classList.contains('is-pass'),
  starsOn: document.querySelectorAll('.debrief-stars .star-on').length,
  grade: document.querySelector('.debrief-grade .grade-badge, .debrief-grade > div:first-child')?.textContent?.trim(),
  score: document.querySelector('.debrief-grade strong')?.textContent?.replace(/\s+/g, ' ').trim(),
  stats: document.querySelector('.debrief-stats')?.innerText?.replace(/\n+/g, ' | '),
  stepsDone: document.querySelectorAll('.debrief-step.done').length,
  stepsTotal: document.querySelectorAll('.debrief-step').length,
  buttons: [...document.querySelectorAll('.debrief-actions button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()),
  crash: !!document.querySelector('.crash-card'),
}))
console.log('overlays', JSON.stringify(overlays))
await page.screenshot({ path: `${OUT}/mission-06-pass-debrief.png` })

const rec = await page.evaluate(() => localStorage.getItem('skyforge.records.v1'))
console.log('records', rec)

/* 6. Back to planner and confirm the record appears on the mission card */
const back = page.locator('.debrief-actions button', { hasText: /Back to planner/ })
if (await back.count()) {
  await back.first().click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${OUT}/mission-07-planner.png` })
  const card = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.task-card')]
    const c = cards.find((el) => el.textContent.includes('Malwa'))
    return c ? { text: c.innerText.replace(/\n+/g, ' | '), rec: c.querySelector('.task-rec')?.innerText?.replace(/\s+/g, ' ').trim(), recStarsOn: c.querySelectorAll('.task-rec .star-on').length, active: c.classList.contains('is-active') } : null
  })
  console.log('planner card', JSON.stringify(card))
}

console.log('errors', errors.length, errors.join(' || ').slice(0, 500))
await browser.close()
