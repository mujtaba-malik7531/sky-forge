import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa/home')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const WIDTHS = (process.env.WIDTHS || '1440,834,390').split(',').map(Number)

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

const SELECTORS = [
  ['hero', '.hero'],
  ['intro', '.chapter-intro'],
  ['fleet', '.chapter-fleet'],
  ['night', '.chapter-night'],
  ['airfields', '.chapter-airfields'],
  ['craft', '.chapter-craft'],
  ['ways', '.chapter-ways'],
  ['cta', '.cta'],
  ['footer', '.site-footer'],
]

for (const width of WIDTHS) {
  const height = width < 600 ? 844 : width < 1000 ? 1000 : 900
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  const errors = []
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(`[console:${width}]`, m.text().slice(0, 240))
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => {
    console.log(`[pageerror:${width}]`, e.message)
    errors.push(e.message)
  })
  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1800)
  await page.screenshot({ path: `${OUT}/${width}-00-hero.png` })

  // Scroll down in steps so reveals, lazy images and the overlay header behave like a real visit.
  const total = await page.evaluate(() => document.documentElement.scrollHeight)
  for (let y = 0; y < total; y += Math.round(height * 0.7)) {
    await page.evaluate((top) => window.scrollTo(0, top), y)
    await page.waitForTimeout(260)
  }
  await page.waitForTimeout(900)

  const info = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('.home img')).map((img) => ({
      src: img.getAttribute('src'),
      ok: img.complete && img.naturalWidth > 0,
      w: img.naturalWidth,
    }))
    return {
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
      height: document.documentElement.scrollHeight,
      images: imgs,
    }
  })
  console.log(`[${width}]`, JSON.stringify(info))

  for (let i = 0; i < SELECTORS.length; i++) {
    const [name, sel] = SELECTORS[i]
    const loc = page.locator(sel).first()
    if (!(await loc.count())) {
      console.log(`[${width}] missing ${sel}`)
      continue
    }
    await loc.evaluate((el) => {
      const top = el.getBoundingClientRect().top + window.scrollY
      window.scrollTo(0, Math.max(0, top - (el.classList.contains('hero') ? 0 : 12)))
    })
    await page.waitForTimeout(700)
    await page.screenshot({ path: `${OUT}/${width}-${String(i + 1).padStart(2, '0')}-${name}.png` })
  }

  // Footer bottom state and full page after all images are loaded.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/${width}-10-footer-bottom.png` })
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${OUT}/${width}-full.png`, fullPage: true })
  console.log(`[${width}] done, errors: ${errors.length}`)
  await page.close()
}

await browser.close()
