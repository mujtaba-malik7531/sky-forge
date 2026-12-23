import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const PLAN = JSON.stringify({ aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 13.5, mode: 'free', taskId: null })
const SETTINGS = JSON.stringify({ quality: 'low', adaptiveResolution: true })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: [
    '--use-angle=swiftshader',
    '--use-gl=angle',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--autoplay-policy=no-user-gesture-required',
  ],
})
const context = await browser.newContext({ viewport: { width: 1024, height: 520 }, deviceScaleFactor: 1 })
await context.addInitScript(
  ([plan, settings]) => {
    try {
      localStorage.setItem('skyforge.plan.v1', plan)
      localStorage.setItem('skyforge.settings.v1', settings)
    } catch {}
  },
  [PLAN, SETTINGS],
)
const page = await context.newPage()
const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text().slice(0, 240))
    console.log('[console error]', m.text().slice(0, 240))
  }
})
page.on('pageerror', (e) => {
  errors.push(e.message.slice(0, 240))
  console.log('[pageerror]', e.message.slice(0, 240))
})

const hud = () =>
  page.evaluate(() => {
    const res = {}
    for (const cell of document.querySelectorAll('.hud-strip > div')) {
      const k = cell.querySelector('span')?.textContent?.trim() ?? '?'
      const v = cell.querySelector('b')?.textContent?.trim() ?? ''
      res[k] = parseFloat(v.replace(/,/g, ''))
    }
    const thr = document.querySelector('.touch-thr-val')?.textContent ?? null
    const toasts = [...document.querySelectorAll('.toast')].map((t) => t.textContent.trim())
    const warns = [...document.querySelectorAll('.warn-pill')].map((t) => t.textContent.trim())
    const status = document.querySelector('.status-meta')?.textContent?.trim() ?? ''
    return { ...res, thr, toasts, warns, status }
  })

const log = (label, v) => console.log(label, typeof v === 'string' ? v : JSON.stringify(v))

await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
await page.locator('.topbar-fly').click()
await page.waitForTimeout(700)
await page.locator('.topbar-fly').click()
await page.waitForSelector('.sim-ui', { timeout: 20000 })
await page.waitForTimeout(3500)
log('spawn', await hud())
await page.screenshot({ path: `${OUT}/e2e-01-spawn.png` })

// 1) Keyboard throttle + camera cycle + toasts
await page.keyboard.down('Shift')
await page.waitForTimeout(1800)
await page.keyboard.up('Shift')
await page.waitForTimeout(400)
let h = await hud()
log('after Shift 1.8s', h)
await page.keyboard.press('c')
await page.waitForTimeout(350)
log('camera C', (await hud()).toasts)
await page.keyboard.press('c')
await page.waitForTimeout(350)
await page.keyboard.press('h')
await page.waitForTimeout(350)
log('HUD toggle H', { toasts: (await hud()).toasts, hudVisible: await page.locator('.hud-strip').count() })
await page.keyboard.press('h')
await page.waitForTimeout(350)

// 2) Pause menu & tabs
await page.keyboard.press('p')
await page.waitForTimeout(500)
log('pause visible', await page.locator('.pause-card').count())
await page.screenshot({ path: `${OUT}/e2e-02-pause.png` })
await page.locator('.pause-link', { hasText: 'Controls guide' }).click()
await page.waitForTimeout(350)
await page.screenshot({ path: `${OUT}/e2e-03-pause-controls.png` })
await page.locator('.pause-link', { hasText: 'Settings' }).click()
await page.waitForTimeout(350)
await page.screenshot({ path: `${OUT}/e2e-04-pause-settings.png` })
await page.locator('.pause-resume').click()
await page.waitForTimeout(500)
log('resumed pause count', await page.locator('.pause-card').count())

// 3) Full throttle via touch throttle -> takeoff roll
const thrBox = await page.locator('.touch-thr-track').boundingBox()
await page.mouse.click(thrBox.x + thrBox.width / 2, thrBox.y + 3)
await page.waitForTimeout(600)
log('full throttle', await hud())
const t0 = Date.now()
let speed = 0
while (Date.now() - t0 < 150000) {
  await page.waitForTimeout(1500)
  h = await hud()
  speed = h.IAS
  if (speed >= 56) break
  if ((Date.now() - t0) % 9000 < 1600) log(`  roll t=${((Date.now() - t0) / 1000).toFixed(0)}s`, { IAS: h.IAS, ALT: h.ALT, VS: h.VS, HDG: h.HDG, thr: h.thr, warns: h.warns })
}
log('rotation speed reached', { elapsed: ((Date.now() - t0) / 1000).toFixed(1), ...(await hud()) })
await page.screenshot({ path: `${OUT}/e2e-05-roll.png` })

// 4) Rotate with virtual yoke (drag down = nose up) and hold back pressure until established in the climb
const stick = await page.locator('.touch-stick').boundingBox()
const cx = stick.x + stick.width / 2
const cy = stick.y + stick.height / 2
await page.mouse.move(cx, cy)
await page.mouse.down()
await page.mouse.move(cx, cy + stick.height * 0.3, { steps: 4 })
const t1 = Date.now()
let airborne = false
let h2 = null
while (Date.now() - t1 < 60000) {
  await page.waitForTimeout(700)
  h2 = await hud()
  if (h2.ALT >= 1905 && h2.VS > 80) {
    airborne = true
    break
  }
}
log('initial climb while holding back pressure', { airborne, ...h2, elapsed: ((Date.now() - t1) / 1000).toFixed(1) })
await page.mouse.up()
await page.waitForTimeout(1500)
h = await hud()
log('after rotate', h)
await page.screenshot({ path: `${OUT}/e2e-06-climb.png` })

// 5) gear up + flaps + camera to external/chase via C, screenshot
const gearBtn = page.locator('.touch-btn', { hasText: /Gear/i }).first()
if (await gearBtn.count()) {
  await gearBtn.click()
  await page.waitForTimeout(800)
  log('gear btn text', (await gearBtn.textContent()).replace(/\s+/g, ' ').trim())
}
await page.keyboard.press('f')
await page.waitForTimeout(600)
await page.keyboard.press('c')
await page.waitForTimeout(1600)
await page.screenshot({ path: `${OUT}/e2e-07-air.png` })
log('final', await hud())

// 6) free-flight landing card not expected yet. Return to planner via pause menu exit.
await page.keyboard.press('p')
await page.waitForTimeout(400)
await page.locator('.pause-exit').click()
await page.waitForTimeout(900)
log('back to planner', { planner: await page.locator('.planner').count(), sim: await page.locator('.sim-root').count() })
log('errors', errors.length + ' ' + errors.join(' || '))
await browser.close()
