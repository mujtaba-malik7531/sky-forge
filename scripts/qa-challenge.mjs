import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const PLAN = JSON.stringify({ aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 6.5, mode: 'challenge', taskId: 'challenge-indore-dawn' })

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
      ias: +s.ias.toFixed(1), agl: +s.agl.toFixed(0), vs: +s.vs.toFixed(0), onGround: s.onGround, crashed: s.crashed,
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
    return { x: +x.toFixed(1), z: +z.toFixed(1) }
  }, o)

await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
console.log('plan', JSON.stringify(await page.evaluate(() => JSON.parse(localStorage.getItem('skyforge.plan.v1') || '{}'))))
await page.locator('.topbar-fly').click()
await page.waitForTimeout(500)
await page.locator('.topbar-fly').click()
await page.waitForSelector('.sim-ui', { timeout: 20000 })
await page.waitForTimeout(3500)

let s = await state()
const hud = await page.evaluate(() => ({
  title: document.querySelector('.task-hud-head strong')?.textContent?.trim(),
  badge: document.querySelector('.task-hud .eyebrow')?.textContent?.trim(),
  steps: [...document.querySelectorAll('.task-steps li')].map((l) => l.textContent.replace(/\s+/g, ' ').trim()),
  status: document.querySelector('.status-route')?.textContent?.replace(/\s+/g, ' ').trim(),
}))
console.log('spawn', JSON.stringify({ ias: s.ias, agl: s.agl, task: s.task, hud }))
await page.screenshot({ path: `${OUT}/challenge-01-spawn.png` })

/* 1. Takeoff */
await teleport({ along: -450, across: 0, aglFt: 140, speedKt: 74, vsFpm: 450, throttle: 0.78, flapIndex: 0 })
await page.waitForTimeout(1800)
s = await state()
console.log('after takeoff', JSON.stringify({ agl: s.agl, step: s.task.step, steps: s.task.steps }))

/* 2. Climb through 350 ft */
await teleport({ along: 900, across: 0, aglFt: 390, speedKt: 86, vsFpm: 250, throttle: 0.72, flapIndex: 0 })
await page.waitForTimeout(1800)
s = await state()
console.log('after climb', JSON.stringify({ agl: s.agl, step: s.task.step, steps: s.task.steps }))

/* 3. Circuit and land */
const zt = await page.evaluate(() => window.__skyforgeSim.world.airportBuild.runway.length / 2 - 40)
const flyLanding = async (label, beforeM, aglFt, speedKt, vsFpm, throttle) => {
  await teleport({ along: -(zt + beforeM), across: 0, aglFt, speedKt, vsFpm, throttle, flapIndex: 2 })
  const t0 = Date.now()
  while (Date.now() - t0 < 60000) {
    await page.waitForTimeout(600)
    s = await state()
    if (s.onGround || s.crashed || s.task?.completed) break
  }
  await page.waitForTimeout(2200)
  s = await state()
  console.log(label, JSON.stringify({ ms: Date.now() - t0, ias: s.ias, onGround: s.onGround, crashed: s.crashed, paused: s.paused, reason: s.pauseReason, task: s.task }))
  return s
}

/* 3a. Firm arrival — expected to miss the 82 target */
await flyLanding('hard arrival', 8, 8, 62, -900, 0.04)
let debrief = await page.evaluate(() => ({
  debrief: !!document.querySelector('.debrief-card'),
  eyebrow: document.querySelector('.debrief-card .eyebrow')?.textContent?.trim(),
  title: document.querySelector('.debrief-card h2')?.textContent?.trim(),
  result: document.querySelector('.debrief-result')?.textContent?.trim(),
  pass: document.querySelector('.debrief-result')?.classList.contains('is-pass'),
  starsOn: document.querySelectorAll('.debrief-stars .star-on').length,
  grade: document.querySelector('.debrief-grade')?.innerText?.replace(/\n+/g, ' ').trim(),
  stats: [...document.querySelectorAll('.debrief-stats > div')].map((d) => d.innerText.replace(/\n+/g, '=')),
  stepsDone: document.querySelectorAll('.debrief-step.done').length,
  stepsTotal: document.querySelectorAll('.debrief-step').length,
  buttons: [...document.querySelectorAll('.debrief-actions button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()),
  crash: !!document.querySelector('.crash-card'),
}))
console.log('fail debrief', JSON.stringify(debrief))
await page.screenshot({ path: `${OUT}/challenge-02-fail-debrief.png` })

/* 3b. Fly again restarts the challenge */
await page.locator('.debrief-actions button', { hasText: /Fly again/ }).first().click()
await page.waitForTimeout(1800)
s = await state()
console.log('after fly again', JSON.stringify({ paused: s.paused, ias: s.ias, onGround: s.onGround, step: s.task?.step, steps: s.task?.steps, debrief: await page.locator('.debrief-card').count() }))

/* 4. Second run — greaser */
await teleport({ along: -450, across: 0, aglFt: 140, speedKt: 74, vsFpm: 450, throttle: 0.78, flapIndex: 0 })
await page.waitForTimeout(1500)
await teleport({ along: 900, across: 0, aglFt: 390, speedKt: 86, vsFpm: 250, throttle: 0.72, flapIndex: 0 })
await page.waitForTimeout(1500)
s = await state()
console.log('second circuit', JSON.stringify({ step: s.task.step, steps: s.task.steps }))
await flyLanding('greaser', 12, 1.2, 56, -170, 0.14)

debrief = await page.evaluate(() => ({
  debrief: !!document.querySelector('.debrief-card'),
  eyebrow: document.querySelector('.debrief-card .eyebrow')?.textContent?.trim(),
  title: document.querySelector('.debrief-card h2')?.textContent?.trim(),
  result: document.querySelector('.debrief-result')?.textContent?.trim(),
  pass: document.querySelector('.debrief-result')?.classList.contains('is-pass'),
  starsOn: document.querySelectorAll('.debrief-stars .star-on').length,
  grade: document.querySelector('.debrief-grade')?.innerText?.replace(/\n+/g, ' ').trim(),
  stats: [...document.querySelectorAll('.debrief-stats > div')].map((d) => d.innerText.replace(/\n+/g, '=')),
  stepsDone: document.querySelectorAll('.debrief-step.done').length,
  stepsTotal: document.querySelectorAll('.debrief-step').length,
  buttons: [...document.querySelectorAll('.debrief-actions button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()),
  crash: !!document.querySelector('.crash-card'),
}))
console.log('pass debrief', JSON.stringify(debrief))
await page.screenshot({ path: `${OUT}/challenge-03-pass-debrief.png` })
console.log('records', await page.evaluate(() => localStorage.getItem('skyforge.records.v1')))

/* 5. Back to planner: record shown on the challenge card */
const back = page.locator('.debrief-actions button', { hasText: /Back to planner/ })
if (await back.count()) {
  await back.first().click()
  await page.waitForTimeout(1500)
  const card = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.task-card')]
    const c = cards.find((el) => el.textContent.includes('Indore Dawn'))
    return c ? { text: c.innerText.replace(/\n+/g, ' | ').slice(0, 260), rec: c.querySelector('.task-rec')?.innerText?.replace(/\s+/g, ' ').trim(), active: c.classList.contains('is-active') } : null
  })
  console.log('planner card', JSON.stringify(card))
  await page.screenshot({ path: `${OUT}/challenge-04-planner.png` })
}

console.log('errors', errors.length, errors.join(' || ').slice(0, 500))
await browser.close()
