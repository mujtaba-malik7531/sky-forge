import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const W = Number(process.env.W || 1440)
const H = Number(process.env.H || 900)
const NAME = process.env.NAME || 'quick'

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
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
page.on('console', (m) => {
  if (m.type() === 'error') console.log('[console]', m.text().slice(0, 300))
})
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto(URL, { waitUntil: 'networkidle' })
await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' })
await page.waitForTimeout(1600)
await page.screenshot({ path: `${OUT}/${NAME}-${W}.png` })
await page.screenshot({ path: `${OUT}/${NAME}-${W}-full.png`, fullPage: true })
await browser.close()
console.log('done')
