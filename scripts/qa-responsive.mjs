import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'

const PLAN = JSON.stringify({ aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 13.5, mode: 'free', taskId: null })

const VIEWPORTS = [
  { name: '1366', w: 1366, h: 768, touch: false },
  { name: '1280', w: 1280, h: 720, touch: false },
  { name: 'tablet', w: 834, h: 1112, touch: true },
  { name: 'phone', w: 390, h: 844, touch: true },
  { name: 'landscape', w: 844, h: 390, touch: true },
]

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

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: vp.w, height: vp.h },
    deviceScaleFactor: 1,
    hasTouch: vp.touch,
    isMobile: vp.touch,
  })
  await context.addInitScript((plan) => {
    try {
      localStorage.setItem('skyforge.plan.v1', plan)
    } catch {}
  }, PLAN)
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
  })
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))

  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForTimeout(2200)
  const overflow = () =>
    page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  let o = await overflow()
  console.log(`[${vp.name}] home overflow: ${o.sw}/${o.cw}`)
  await page.screenshot({ path: `${OUT}/home-${vp.name}.png` })
  if (vp.name === 'phone' || vp.name === 'tablet') {
    await page.screenshot({ path: `${OUT}/home-${vp.name}-full.png`, fullPage: true })
  }

  await page.locator('.nav-link').nth(2).click()
  await page.waitForTimeout(700)
  o = await overflow()
  console.log(`[${vp.name}] planner overflow: ${o.sw}/${o.cw}`)
  await page.screenshot({ path: `${OUT}/planner-${vp.name}.png` })

  // start flight via topbar button
  await page.locator('.topbar-fly').click()
  await page.waitForTimeout(4200)
  o = await overflow()
  const info = await page.evaluate(() => {
    const rects = (sel) => {
      const el = document.querySelector(sel)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) }
    }
    const vis = (sel) => {
      const el = document.querySelector(sel)
      if (!el) return false
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0
    }
    return {
      compact: !!document.querySelector('.sim-ui.is-compact'),
      error: !!document.querySelector('.sim-error-root'),
      status: rects('.sim-status'),
      quick: rects('.sim-quickbar'),
      hud: rects('.hud-strip'),
      dock: rects('.sim-dock'),
      systems: vis('.systems') ? rects('.systems') : null,
      right: vis('.sim-right') ? rects('.sim-right') : null,
      stick: vis('.touch-stick') ? rects('.touch-stick') : null,
      cluster: vis('.touch-cluster') ? rects('.touch-cluster') : null,
      throttle: vis('.touch-throttle') ? rects('.touch-throttle') : null,
      taskHud: vis('.task-hud') ? rects('.task-hud') : null,
      dockScroll: (() => {
        const d = document.querySelector('.sim-dock')
        return d ? { sw: d.scrollWidth, cw: d.clientWidth } : null
      })(),
    }
  })
  console.log(`[${vp.name}] sim overflow: ${o.sw}/${o.cw}`, JSON.stringify(info))
  console.log(`[${vp.name}] errors: ${errors.length}`, errors.slice(0, 3).join(' || '))
  await page.screenshot({ path: `${OUT}/sim-${vp.name}.png` })
  await context.close()
}

await browser.close()
