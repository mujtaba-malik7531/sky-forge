// Verifies the in-sim performance monitor and 5-tier quality picker.
import { chromium } from 'playwright-core'

const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'],
})
const context = await browser.newContext({ viewport: { width: 1024, height: 520 }, deviceScaleFactor: 1 })
const page = await context.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text().slice(0, 300)}`) })
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message.slice(0, 300)))
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
await page.locator('.topbar-fly').first().click()
await page.waitForSelector('.launch-quality', { timeout: 10000 })
const radios = await page.locator('.launch-quality button').allInnerTexts()
console.log('quality options:', JSON.stringify(radios))
// pick High (index 2)
await page.locator('.launch-quality button').nth(2).click()
await page.waitForTimeout(200)
await page.locator('.launch-btn').click()
await page.waitForSelector('.sim-ui', { timeout: 20000 })
await page.waitForTimeout(1500)
console.log('perf toggle box:', JSON.stringify(await page.evaluate(() => {
  const el = document.querySelector('.perf-toggle')
  const meta = document.querySelector('.status-meta')
  const r = el?.getBoundingClientRect()
  const cs = el ? getComputedStyle(el) : null
  const mcs = meta ? getComputedStyle(meta) : null
  return { rect: r ? [r.x, r.y, r.width, r.height] : null, display: cs?.display, vis: cs?.visibility, opacity: cs?.opacity, metaDisplay: mcs?.display, metaOverflow: mcs?.overflow, metaRect: meta ? (() => { const b = meta.getBoundingClientRect(); return [b.x, b.y, b.width, b.height] })() : null }
})))
await page.locator('.sim-quickbar .qbtn[title="Performance monitor"]').click()
await page.waitForTimeout(1500)
const grid = await page.locator('.perf-grid > div').allInnerTexts()
console.log('perf grid:', JSON.stringify(grid.map((t) => t.replace(/\s+/g, ' '))))
const state = await page.evaluate(() => {
  const sim = window.__skyforgeSim
  return {
    drawCalls: sim.renderer.info.render.calls,
    triangles: sim.renderer.info.render.triangles,
    geometries: sim.renderer.info.memory.geometries,
    textures: sim.renderer.info.memory.textures,
    clouds: sim.world.cloudCount,
    chunks: sim.world.terrainChunkCount,
    trees: sim.world.placedTrees,
  }
})
console.log('renderer:', JSON.stringify(state))
console.log('console issues:', errors.length ? errors.join(' | ') : 'none')
await page.screenshot({ path: 'qa/perf-panel.png' })
await browser.close()
