import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const W = Number(process.env.W || 1440)
const H = Number(process.env.H || 900)
const TAG = process.env.TAG || 'vt'
const touch = process.env.TOUCH === '1'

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
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch })
const page = await context.newPage()
const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text().slice(0, 200))
    console.log('[console]', m.text().slice(0, 200))
  }
})
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.log('[pageerror]', e.message)
})

const shot = async (name, full = false) => {
  await page.screenshot({ path: `${OUT}/${TAG}-${name}.png`, fullPage: full })
  const o = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }))
  console.log(`shot ${TAG}-${name}`, o.sw > o.cw ? `OVERFLOW ${o.sw}/${o.cw}` : 'ok')
}

await page.goto(URL, { waitUntil: 'networkidle' })
await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' })
await page.waitForTimeout(2400)
await shot('home')
await shot('home-full', true)

// Hangar
await page.getByRole('button', { name: 'Hangar', exact: true }).click()
await page.waitForTimeout(2400)
await shot('hangar')
await shot('hangar-full', true)

// Planner
await page.locator('.nav-link').nth(2).click()
await page.waitForTimeout(900)
await shot('planner')
await shot('planner-full', true)

// Settings modal
await page.locator('.topbar-gear').click()
await page.waitForTimeout(500)
await shot('settings')
const closeBtn = page.locator('.modal-head .icon-btn, .settings-modal .icon-btn').first()
if (await closeBtn.count()) await closeBtn.click()
await page.waitForTimeout(300)

// Start flight via topbar
await page.locator('.topbar-fly').click()
await page.waitForSelector('.sim-ui', { timeout: 20000 })
await page.waitForTimeout(4200)
await shot('sim')

// Pause
await page.locator('.sim-quickbar .qbtn-pause').click()
await page.waitForTimeout(600)
await shot('pause')
const tabs = await page.locator('.pause-nav .pause-link').allTextContents()
console.log('pause nav:', tabs.map((t) => t.replace(/\s+/g, ' ').trim()).join(' | '))
const controlsLink = page.locator('.pause-link', { hasText: 'Controls' }).first()
if (await controlsLink.count()) {
  await controlsLink.click()
  await page.waitForTimeout(500)
  await shot('pause-controls')
}
const settingsLink = page.locator('.pause-link', { hasText: 'Settings' }).first()
if (await settingsLink.count()) {
  await settingsLink.click()
  await page.waitForTimeout(500)
  await shot('pause-settings')
}

const info = await page.evaluate(() => ({
  compact: !!document.querySelector('.sim-ui.is-compact'),
  status: document.querySelector('.status-main')?.textContent,
  dock: document.querySelectorAll('.sim-dock .instrument').length,
}))
console.log('sim info:', JSON.stringify(info), 'errors:', errors.length)
await browser.close()
