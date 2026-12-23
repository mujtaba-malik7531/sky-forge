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
  if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}]`, m.text().slice(0, 300))
  if (m.type() === 'error') errors.push(m.text())
})
page.on('pageerror', (e) => {
  console.log('[pageerror]', e.message)
  errors.push(e.message)
})

await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(3500)
const heroCanvas = await page.locator('.hero canvas').count()
console.log('hero canvas count (expected 0):', heroCanvas)
const heroInfo = await page.evaluate(() => {
  const img = document.querySelector('.hero-scene img')
  const title = document.querySelector('.hero-title')
  return {
    image: img ? { src: img.getAttribute('src'), complete: img.complete, naturalWidth: img.naturalWidth } : null,
    title: title ? title.textContent.trim().replace(/\s+/g, ' ') : null,
  }
})
console.log('hero:', JSON.stringify(heroInfo))
await page.waitForTimeout(1300)
await page.screenshot({ path: `${OUT}/home-1440.png` })
await page.screenshot({ path: `${OUT}/home-1440-full.png`, fullPage: true })

// Horizontal overflow check
const overflow = await page.evaluate(() => ({
  scrollW: document.documentElement.scrollWidth,
  clientW: document.documentElement.clientWidth,
}))
console.log('overflow:', JSON.stringify(overflow), 'errors:', errors.length)
await browser.close()
