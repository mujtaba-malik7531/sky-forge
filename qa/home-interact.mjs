import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa/home')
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

const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') console.log('[console]', m.text().slice(0, 240))
  if (m.type() === 'error') errors.push(m.text())
})
page.on('pageerror', (e) => {
  console.log('[pageerror]', e.message)
  errors.push(e.message)
})
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)

// Header state at top
const headerTop = await page.evaluate(() => {
  const el = document.querySelector('.topbar')
  const cs = getComputedStyle(el)
  return { cls: el.className, pos: cs.position, bg: cs.backgroundColor, bgImage: cs.backgroundImage.slice(0, 60) }
})
console.log('header top:', JSON.stringify(headerTop))

// Scroll to fleet, switch aircraft
await page.locator('.chapter-fleet').scrollIntoViewIfNeeded()
await page.waitForTimeout(700)
await page.locator('.fleet-tab', { hasText: 'Boeing 737-800' }).click()
await page.waitForTimeout(600)
console.log(
  'fleet after switch:',
  JSON.stringify({
    name: await page.locator('.fleet-plate-name').textContent(),
    active: await page.locator('.fleet-tab.is-active').textContent(),
  }),
)
await page.locator('.chapter-fleet').screenshot({ path: `${OUT}/1440-fleet-b737.png` })

// Scroll to airfields, switch field and screenshot detail
await page.locator('.chapter-airfields').scrollIntoViewIfNeeded()
await page.waitForTimeout(600)
await page.locator('.field-row', { hasText: 'VABB' }).click()
await page.waitForTimeout(600)
console.log('field after switch:', JSON.stringify({ title: await page.locator('.field-detail h3').textContent(), active: await page.locator('.field-row.is-active strong').textContent() }))
await page.locator('.chapter-airfields').screenshot({ path: `${OUT}/1440-airfields-vabb.png` })

// Hover state on primary button
await page.locator('.chapter-airfields .field-detail .btn-primary').hover()
await page.waitForTimeout(300)

// Header state after scroll
const headerScrolled = await page.evaluate(() => {
  const el = document.querySelector('.topbar')
  const cs = getComputedStyle(el)
  return { cls: el.className, pos: cs.position, bg: cs.backgroundColor }
})
console.log('header scrolled:', JSON.stringify(headerScrolled))

// Test navigation wiring
await page.locator('.field-detail .btn-primary').click()
await page.waitForTimeout(700)
console.log(
  'plan from Mumbai ->',
  JSON.stringify({
    planner: await page.locator('.planner').count(),
    summary: (await page.locator('.plan-summary, .planner-summary, .planner').first().innerText()).replace(/\s+/g, ' ').slice(0, 220),
  }),
)

// Back home, test ways button and night button
await page.locator('.topbar-brand').click()
await page.waitForTimeout(900)
await page.locator('.way-row', { hasText: 'Flight training' }).locator('.way-btn').click()
await page.waitForTimeout(600)
console.log('choose lesson -> planner:', await page.locator('.planner').count())
await page.locator('.topbar-brand').click()
await page.waitForTimeout(900)
await page.locator('.night-actions .btn-primary').click()
await page.waitForTimeout(600)
console.log(
  'night flight -> planner:',
  JSON.stringify({ planner: await page.locator('.planner').count(), text: (await page.locator('.plan-bar, .launch-bar, .planner').first().innerText()).replace(/\s+/g, ' ').slice(0, 200) }),
)

console.log('errors:', errors.length)
await browser.close()
