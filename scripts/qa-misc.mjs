import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const PLAN = JSON.stringify({ aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 10, mode: 'free', taskId: null })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'],
})
const context = await browser.newContext({ viewport: { width: 1280, height: 700 }, deviceScaleFactor: 1 })
await context.addInitScript((p) => {
  localStorage.setItem('skyforge.plan.v1', p)
  localStorage.setItem(
    'skyforge.settings.v1',
    JSON.stringify({ quality: 'low', adaptiveResolution: false, masterVolume: 0, engineVolume: 0, windVolume: 0, warningVolume: 0, showHud: true, invertPitch: false }),
  )
}, PLAN)
const page = await context.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.log('[console error]', m.text().slice(0, 240)) } })
page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message.slice(0, 240)) })

const snap = () =>
  page.evaluate(() => {
    const sim = window.__skyforgeSim
    if (!sim) return null
    const s = sim.getSnapshot()
    return { ias: +s.ias.toFixed(1), agl: +s.agl.toFixed(0), onGround: s.onGround, crashed: s.crashed, x: +s.x.toFixed(1), z: +s.z.toFixed(1), paused: sim.physicsPaused, pauseReason: sim.pauseReason }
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
    p.quaternion.setFromAxisAngle(p.position.clone().set(0, 1, 0), -h)
    p.angularVelocity.set(0, 0, 0)
    p.onGround = false
    p.wasOnGround = false
    sim.gearDown = true
    if (o.flapIndex !== undefined) sim.flapIndex = o.flapIndex
    if (o.throttle !== undefined) sim.input.setThrottle(o.throttle)
    return { x, z }
  }, o)

await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
await page.locator('.topbar-fly').click()
await page.waitForTimeout(500)
await page.locator('.topbar-fly').click()
await page.waitForSelector('.sim-ui', { timeout: 20000 })
await page.waitForTimeout(3500)

/* ---------------- 1. Layout summary ---------------- */
let info = await page.evaluate(() => ({
  compact: document.querySelector('.sim-ui')?.classList.contains('is-compact'),
  systems: !!document.querySelector('.systems'),
  dockWidgets: document.querySelectorAll('.sim-dock .instrument').length,
  fuelGauge: !!document.querySelector('.sim-dock .fuel-gauge'),
  minimap: !!document.querySelector('.minimap-svg'),
  hudCells: document.querySelectorAll('.hud-strip > div').length,
  status: document.querySelector('.sim-status')?.innerText.replace(/\n+/g, ' | '),
  quickbar: [...document.querySelectorAll('.sim-quickbar .qbtn')].map((b) => b.title),
}))
console.log('layout', JSON.stringify(info))

/* ---------------- 2. HUD toggle (H key + quickbar) ---------------- */
await page.keyboard.press('h')
await page.waitForTimeout(450)
let hud = await page.evaluate(() => document.querySelectorAll('.hud-strip').length)
console.log('H pressed -> hud strips:', hud)
await page.keyboard.press('h')
await page.waitForTimeout(450)
hud = await page.evaluate(() => document.querySelectorAll('.hud-strip').length)
console.log('H again -> hud strips:', hud)
await page.locator('.sim-quickbar .qbtn[title^="Toggle HUD"]').click()
await page.waitForTimeout(450)
hud = await page.evaluate(() => document.querySelectorAll('.hud-strip').length)
console.log('quickbar HUD click -> hud strips:', hud)
await page.locator('.sim-quickbar .qbtn[title^="Toggle HUD"]').click()
await page.waitForTimeout(450)
hud = await page.evaluate(() => document.querySelectorAll('.hud-strip').length)
console.log('quickbar HUD click again -> hud strips:', hud)

/* ---------------- 3. Help / controls guide from quickbar ---------------- */
await page.locator('.sim-quickbar .qbtn[title^="Controls guide"]').click()
await page.waitForTimeout(700)
let modal = await page.evaluate(() => ({
  pause: !!document.querySelector('.pause-card'),
  activeLink: document.querySelector('.pause-link.is-active')?.textContent?.trim(),
  guide: !!document.querySelector('.pause-content .control-guide, .pause-content .guide, .pause-content [class*="guide"]'),
  contentText: document.querySelector('.pause-content')?.innerText.replace(/\n+/g, ' | ').slice(0, 260),
}))
console.log('help modal', JSON.stringify(modal))
await page.screenshot({ path: `${OUT}/misc-01-controls-guide.png` })

/* ---------------- 4. Settings tab inside pause ---------------- */
await page.locator('.pause-link', { hasText: 'Settings' }).click()
await page.waitForTimeout(500)
modal = await page.evaluate(() => ({
  settings: !!document.querySelector('.pause-content .settings-panel'),
  sliders: document.querySelectorAll('.pause-content .settings-panel input[type=range]').length,
  toggles: [...document.querySelectorAll('.pause-content .toggle-row')].map((b) => `${b.querySelector('.toggle-text span')?.textContent}:${b.getAttribute('aria-checked')}`),
}))
console.log('settings tab', JSON.stringify(modal))
await page.screenshot({ path: `${OUT}/misc-02-pause-settings.png` })

// Invert pitch ON
await page.locator('.pause-content .toggle-row', { hasText: 'Invert pitch' }).click()
await page.waitForTimeout(400)
let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('skyforge.settings.v1') || '{}'))
console.log('after invert pitch toggle -> localStorage.invertPitch =', stored.invertPitch, 'aria =', await page.locator('.pause-content .toggle-row', { hasText: 'Invert pitch' }).getAttribute('aria-checked'))

// Change sensitivity slider to 1.2
await page.locator('.pause-content .slider-row', { hasText: 'Control sensitivity' }).locator('input[type=range]').fill('1.2')
await page.waitForTimeout(300)
stored = await page.evaluate(() => JSON.parse(localStorage.getItem('skyforge.settings.v1') || '{}'))
console.log('sensitivity ->', stored.sensitivity, 'sim.input setting:', await page.evaluate(() => window.__skyforgeSim.input.settings.sensitivity))

await page.locator('.pause-resume').click()
await page.waitForTimeout(800)

/* ---------------- 5. Inverted axis actually inverts ---------------- */
await page.keyboard.down('s')
await page.waitForTimeout(600)
let axes = await page.evaluate(() => window.__skyforgeSim.input.getAxes())
await page.keyboard.up('s')
console.log('hold S with invertPitch=true -> axes.pitch =', axes.pitch.toFixed(2), '(expect negative)')
await page.waitForTimeout(400)
await page.keyboard.press('r')
await page.waitForTimeout(800)

// Open pause via quickbar button, revert inversion
await page.locator('.sim-quickbar .qbtn-pause').click()
await page.waitForTimeout(600)
console.log('quickbar pause ->', JSON.stringify(await snap()))
await page.locator('.pause-link', { hasText: 'Settings' }).click()
await page.waitForTimeout(400)
await page.locator('.pause-content .toggle-row', { hasText: 'Invert pitch' }).click()
await page.waitForTimeout(300)
await page.locator('.pause-resume').click()
await page.waitForTimeout(800)
await page.keyboard.down('s')
await page.waitForTimeout(600)
axes = await page.evaluate(() => window.__skyforgeSim.input.getAxes())
await page.keyboard.up('s')
console.log('hold S with invertPitch=false -> axes.pitch =', axes.pitch.toFixed(2), '(expect positive)')
await page.waitForTimeout(400)
await page.keyboard.press('r')
await page.waitForTimeout(1000)
console.log('after R reset ->', JSON.stringify(await snap()))

/* ---------------- 6. Crash overlay ---------------- */
await teleport({ along: -350, across: 0, aglFt: 650, speedKt: 85, vsFpm: -9500, throttle: 0.4, flapIndex: 0 })
const tc = Date.now()
let crashed = false
while (Date.now() - tc < 25000) {
  await page.waitForTimeout(600)
  const s = await snap()
  if (s?.crashed) { crashed = true; break }
}
if (!crashed) {
  console.log('teleport dive did not crash in time; forcing physics crash')
  await page.evaluate(() => window.__skyforgeSim.physics.crash('Hard impact'))
  await page.waitForTimeout(1200)
}
await page.waitForTimeout(1500)
const crashInfo = await page.evaluate(() => ({
  crashCard: !!document.querySelector('.crash-card'),
  eyebrow: document.querySelector('.crash-card .eyebrow')?.textContent?.trim(),
  title: document.querySelector('.crash-card h2')?.textContent?.trim(),
  reason: document.querySelector('.crash-card .crash-reason')?.textContent?.trim(),
  sub: document.querySelector('.crash-card .crash-sub')?.textContent?.trim(),
  buttons: [...document.querySelectorAll('.crash-card .debrief-actions button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()),
  landingCard: !!document.querySelector('.landing-card'),
  physicsCrashReason: window.__skyforgeSim.physics.crashReason,
  crashed: window.__skyforgeSim.getSnapshot().crashed,
}))
console.log('crash', JSON.stringify(crashInfo))
await page.screenshot({ path: `${OUT}/misc-03-crash.png` })

/* ---------------- 7. Reposition on runway ---------------- */
await page.locator('.crash-card .debrief-actions button').first().click()
await page.waitForTimeout(1800)
info = await page.evaluate(() => ({
  crashCard: !!document.querySelector('.crash-card'),
  landingCard: !!document.querySelector('.landing-card'),
  paused: window.__skyforgeSim.physicsPaused,
  ias: +window.__skyforgeSim.getSnapshot().ias.toFixed(1),
  onGround: window.__skyforgeSim.getSnapshot().onGround,
  crashed: window.__skyforgeSim.getSnapshot().crashed,
  crashReason: window.__skyforgeSim.physics.crashReason,
  toast: [...document.querySelectorAll('.toast')].map((t) => t.textContent.trim()),
}))
console.log('after reposition', JSON.stringify(info))

/* ---------------- 8. Free-flight landing card + R reset ---------------- */
const zt = await page.evaluate(() => window.__skyforgeSim.world.airportBuild.runway.length / 2 - 40)
await teleport({ along: -(zt + 30), across: 0, aglFt: 3, speedKt: 60, vsFpm: -120, throttle: 0.12, flapIndex: 2 })
const tl = Date.now()
let landed = false
while (Date.now() - tl < 40000) {
  await page.waitForTimeout(600)
  const s = await snap()
  if (s?.onGround || s?.crashed) { landed = true; break }
}
await page.waitForTimeout(1500)
const landInfo = await page.evaluate(() => ({
  onGround: window.__skyforgeSim.getSnapshot().onGround,
  crashed: window.__skyforgeSim.getSnapshot().crashed,
  landingCard: !!document.querySelector('.landing-card'),
  cardText: document.querySelector('.landing-card')?.innerText.replace(/\n+/g, ' | '),
  toasts: [...document.querySelectorAll('.toast')].map((t) => t.textContent.replace(/\s+/g, ' ').trim()),
  report: window.__skyforgeSim.getSnapshot().landing,
}))
console.log('landed', landed, 'in', Date.now() - tl, 'ms', JSON.stringify(landInfo))
await page.screenshot({ path: `${OUT}/misc-04-landing-card.png` })

await page.keyboard.press('r')
await page.waitForTimeout(1600)
info = await page.evaluate(() => ({
  landingCard: !!document.querySelector('.landing-card'),
  onGround: window.__skyforgeSim.getSnapshot().onGround,
  ias: +window.__skyforgeSim.getSnapshot().ias.toFixed(1),
  paused: window.__skyforgeSim.physicsPaused,
}))
console.log('after R reset -> landing card cleared:', !info.landingCard, JSON.stringify(info))
await page.screenshot({ path: `${OUT}/misc-05-after-reset.png` })

/* ---------------- 9. Pause -> Exit to planner ---------------- */
await page.keyboard.press('p')
await page.waitForTimeout(600)
const pausedOk = await page.evaluate(() => !!document.querySelector('.pause-card'))
await page.locator('.pause-exit').click()
await page.waitForTimeout(1500)
const planner = await page.evaluate(() => ({
  heading: document.querySelector('h1')?.textContent?.trim(),
  hasPlanner: !!document.querySelector('.planner-layout'),
  simGone: !document.querySelector('.sim-root'),
  storedPlan: JSON.parse(localStorage.getItem('skyforge.plan.v1') || '{}'),
}))
console.log('exit to planner', JSON.stringify({ pausedOk, ...planner }))

console.log('errors', errors.length, errors.join(' || ').slice(0, 500))
await browser.close()
