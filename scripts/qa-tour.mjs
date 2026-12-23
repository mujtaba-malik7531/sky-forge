import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'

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

const errors = []
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
page.on('console', (m) => {
  if (m.type() === 'error') {
    console.log('[error]', m.text().slice(0, 300))
    errors.push(m.text())
  }
})
page.on('pageerror', (e) => {
  console.log('[pageerror]', e.message)
  errors.push(e.message)
})

const shot = async (name, full = false) => {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full })
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  console.log(`shot ${name}`, o.sw > o.cw ? `OVERFLOW ${o.sw}/${o.cw}` : 'ok')
}

await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)
await shot('home-full', true)

// Hangar
await page.getByRole('button', { name: 'Hangar', exact: true }).click()
await page.waitForTimeout(2500)
await shot('hangar-1440')
await shot('hangar-1440-full', true)
const hangarItems = await page.locator('.hangar-item').allTextContents()
console.log('hangar items:', hangarItems.map((s) => s.replace(/\s+/g, ' ').trim()).join(' | '))
// select 737 and F16 for stage shots
for (const idx of [1, 2]) {
  await page.locator('.hangar-item').nth(idx).click()
  await page.waitForTimeout(2200)
  await shot(`hangar-ac-${idx}`)
}

// Planner
await page.getByRole('button', { name: 'Flight planner', exact: true }).click()
await page.waitForTimeout(900)
await shot('planner-1440')
await shot('planner-1440-full', true)

// Settings modal
await page.locator('.topbar-gear').click()
await page.waitForTimeout(500)
await shot('settings-modal')
const closeBtn = page.locator('.modal-head .icon-btn, .settings-modal .icon-btn').first()
if (await closeBtn.count()) await closeBtn.click()
await page.waitForTimeout(300)

// Start flight (topbar)
await page.locator('.topbar-fly').click()
await page.waitForTimeout(4500)
await shot('sim-1440')
const simInfo = await page.evaluate(() => {
  const c = document.querySelector('.sim-canvas')
  return {
    canvas: c ? { w: c.width, h: c.height } : null,
    err: !!document.querySelector('.sim-error-root'),
    status: document.querySelector('.status-main')?.textContent,
    dock: document.querySelectorAll('.sim-dock .instrument').length,
  }
})
console.log('sim:', JSON.stringify(simInfo), 'errors:', errors.length)
await browser.close()
