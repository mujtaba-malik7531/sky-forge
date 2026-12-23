import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const PLAN = JSON.stringify({ aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 16.5, mode: 'training', taskId: 'training-landing' })
const W = Number(process.env.QA_W || 640)
const H = Number(process.env.QA_H || 360)

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'],
})
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
await context.addInitScript((p) => {
  localStorage.setItem('skyforge.plan.v1', p)
  localStorage.setItem('skyforge.settings.v1', JSON.stringify({ quality: 'low', adaptiveResolution: true, masterVolume: 0, engineVolume: 0, windVolume: 0, warningVolume: 0 }))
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
    const rw = sim.world.airportBuild.runway
    const h = (rw.heading * Math.PI) / 180
    const zt = rw.length / 2 - 40
    const tx = -zt * Math.sin(h)
    const tz = zt * Math.cos(h)
    const dx = s.x - tx
    const dz = s.z - tz
    const along = -(dx * Math.sin(h) - dz * Math.cos(h))
    const across = dx * Math.cos(h) + dz * Math.sin(h)
    return {
      ias: s.ias, alt: s.altitude, agl: s.agl, vs: s.vs, heading: s.heading, pitch: s.pitch, roll: s.roll,
      thr: s.throttle, flaps: s.flaps, flapIndex: s.flapIndex, gear: s.gear, rpm: s.rpm,
      onGround: s.onGround, crashed: s.crashed, stallWarn: s.stallWarning, stall: s.stall, damage: s.damage,
      along, across, rwHeading: rw.heading,
      task: ts ? { step: ts.activeStep, steps: ts.steps.map((x) => `${x.done ? 'x' : x.active ? '>' : ' '} ${x.label}`), completed: ts.completed, passed: ts.passed, result: ts.resultText, landing: ts.landing } : null,
      fps: sim.fps, paused: sim.physicsPaused, pauseReason: sim.pauseReason,
    }
  })

await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
await page.locator('.topbar-fly').click()
await page.waitForTimeout(500)
await page.locator('.topbar-fly').click()
await page.waitForSelector('.sim-ui', { timeout: 20000 })
await page.waitForTimeout(3500)
let s = await state()
console.log('spawn', JSON.stringify({ ias: s.ias.toFixed(1), agl: s.agl.toFixed(0), vs: s.vs.toFixed(0), along: s.along.toFixed(0), fps: s.fps.toFixed(1), task: s.task.steps[0] }))
await page.screenshot({ path: `${OUT}/landing-01-spawn.png` })

// Set flaps one more notch via the touch button, as a pilot would
await page.locator('.touch-btn', { hasText: /Flaps Down/i }).first().click()
await page.waitForTimeout(700)
s = await state()
console.log('flaps set', s.flapIndex, 'step', s.task.step, s.task.steps[0])

// Prepare analog yoke pointer (captured)
const stick = await page.locator('.touch-stick').boundingBox()
const scx = stick.x + stick.width / 2
const scy = stick.y + stick.height / 2
const radius = stick.width / 2 - 16
await page.mouse.move(scx, scy)
await page.mouse.down()
// Use keyboard Shift / Ctrl for throttle while the mouse holds the yoke.
const t0 = Date.now()
let lastLog = 0
let phase = 'approach'
let thrKey = null
const holdThr = async (key, ms) => {
  if (thrKey === key) return
  if (thrKey) await page.keyboard.up(thrKey)
  thrKey = key
  if (key) {
    await page.keyboard.down(key)
    if (ms > 0) await page.waitForTimeout(ms)
  }
}
while (Date.now() - t0 < 520000) {
  s = await state()
  if (!s || s.task?.completed || s.crashed || s.onGround) break
  const elapsed = ((Date.now() - t0) / 1000).toFixed(0)
  const agl = s.agl
  const gs = s.ias * 0.514444
  const targetAgl = 20 + Math.max(0, s.along) * (780 / 3600)
  const pathVs = -gs * 0.222 * 60
  let vsCmd = pathVs + (targetAgl - agl) * 2.4
  vsCmd = Math.max(-1100, Math.min(350, vsCmd))
  const vsErr = vsCmd - s.vs
  let pitchCmd = Math.max(-0.3, Math.min(0.4, vsErr * 0.0016))
  const spdT = agl > 120 ? 68 : 66
  let thrCmd = Math.max(0, Math.min(0.85, 0.34 + (spdT - s.ias) * 0.035))
  if (agl < 18 && s.along < 800 && s.along > -200) {
    phase = 'flare'
    thrCmd = 0
    pitchCmd = Math.max(pitchCmd, 0.16 + Math.max(0, -s.vs - 180) * 0.0007)
  }
  // lateral guidance: steer with a small bank angle toward extended centreline
  const desiredRoll = Math.max(-12, Math.min(12, -s.across * 0.5 + (s.rwHeading - s.heading) * 0.8))
  const rollCmd = Math.max(-0.5, Math.min(0.5, (desiredRoll - s.roll) * 0.06))

  await page.mouse.move(scx + rollCmd * radius, scy + pitchCmd * radius, { steps: 2 })

  // throttle: proportional hold of Shift / Ctrl, pulse in small bursts
  if (Math.abs(thrCmd - s.thr) > 0.035) {
    const key = thrCmd > s.thr ? 'Shift' : 'Control'
    await holdThr(key, Math.max(60, Math.min(240, Math.abs(thrCmd - s.thr) * 600)))
    await holdThr(null, 0)
  }

  if (Date.now() - lastLog > 6000) {
    lastLog = Date.now()
    console.log(`t=${elapsed}s`, JSON.stringify({ ias: +s.ias.toFixed(0), agl: +agl.toFixed(0), tgt: +targetAgl.toFixed(0), vs: +s.vs.toFixed(0), vsCmd: +vsCmd.toFixed(0), along: +s.along.toFixed(0), across: +s.across.toFixed(1), hdg: +s.heading.toFixed(1), roll: +s.roll.toFixed(1), pitch: +s.pitch.toFixed(1), thr: +s.thr.toFixed(2), step: s.task.step, phase }))
  }
}
await page.mouse.up()
if (thrKey) await page.keyboard.up(thrKey)
s = await state()
console.log('touchdown', JSON.stringify({ ias: +s.ias.toFixed(1), agl: +s.agl.toFixed(1), along: +s.along.toFixed(0), across: +s.across.toFixed(1), onGround: s.onGround, crashed: s.crashed, stall: s.stall, task: s.task }))
await page.screenshot({ path: `${OUT}/landing-02-touchdown.png` })

if (s && s.onGround && !s.crashed) {
  // Hold the on-screen brake button (latched) by clicking it, then wait for the roll-out.
  const brakeBtn = page.locator('.touch-btn', { hasText: /Brake/i }).first()
  await brakeBtn.click()
  const tb = Date.now()
  while (Date.now() - tb < 90000) {
    await page.waitForTimeout(600)
    s = await state()
    if (!s || s.ias < 3) break
  }
  console.log('after braking', JSON.stringify({ ias: +s.ias.toFixed(1), along: +s.along.toFixed(0), onGround: s.onGround, task: s.task }))
  await page.waitForTimeout(2500)
  s = await state()
  await page.screenshot({ path: `${OUT}/landing-03-debrief.png` })
  const overlays = await page.evaluate(() => ({
    debrief: !!document.querySelector('.debrief-card'),
    result: document.querySelector('.debrief-result')?.textContent?.trim(),
    landing: document.querySelector('.debrief-landing')?.innerText?.replace(/\n+/g, ' | '),
    starsOn: document.querySelectorAll('.stars .is-on, .stars .on, .star.is-on').length,
    starsHtml: document.querySelector('.debrief-card .stars')?.innerHTML?.slice(0, 200),
    buttons: [...document.querySelectorAll('.debrief-actions button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()),
    crash: !!document.querySelector('.crash-card'),
  }))
  console.log('overlays', JSON.stringify(overlays))
  console.log('final state', JSON.stringify({ paused: s.paused, pauseReason: s.pauseReason, task: s.task }))
}
console.log('errors', errors.length, errors.join(' || ').slice(0, 400))
await browser.close()
