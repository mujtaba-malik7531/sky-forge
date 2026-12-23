import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa')
mkdirSync(OUT, { recursive: true })
const URL = 'http://127.0.0.1:5173/'
const only = process.argv[2] || ''
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'],
})
const context = await browser.newContext({ viewport: { width: 1280, height: 700 }, deviceScaleFactor: 1 })
const page = await context.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.log('[err]', m.text().slice(0, 200)) } })
page.on('pageerror', (e) => { errors.push(e.message); console.log('[pageerror]', e.message.slice(0, 200)) })

const SCENARIOS = [
  { name: 'c172-vaid-day', plan: { aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 9, mode: 'free', taskId: null }, cameras: ['cockpit', 'chase'] },
  { name: 'c172-vaid-night', plan: { aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 21, mode: 'free', taskId: null }, cameras: ['cockpit', 'chase'] },
  { name: 'c172-vaid-storm', plan: { aircraftId: 'c172', airportId: 'VAID', weatherId: 'storm', hour: 15, mode: 'free', taskId: null }, cameras: ['chase'] },
  { name: 'c172-vaid-fog', plan: { aircraftId: 'c172', airportId: 'VAID', weatherId: 'fog', hour: 7, mode: 'free', taskId: null }, cameras: ['chase'] },
  { name: 'c172-vaid-rain', plan: { aircraftId: 'c172', airportId: 'VAID', weatherId: 'rain', hour: 14, mode: 'free', taskId: null }, cameras: ['chase'] },
  { name: 'b737-omdb-night', plan: { aircraftId: 'b737', airportId: 'OMDB', weatherId: 'clear', hour: 21, mode: 'free', taskId: null }, cameras: ['chase', 'cockpit'] },
  { name: 'b737-egll-overcast', plan: { aircraftId: 'b737', airportId: 'EGLL', weatherId: 'overcast', hour: 9.5, mode: 'free', taskId: null }, cameras: ['chase', 'cockpit'] },
  { name: 'f16-vidp-day', plan: { aircraftId: 'f16', airportId: 'VIDP', weatherId: 'partly', hour: 16.5, mode: 'free', taskId: null }, cameras: ['chase', 'cockpit'] },
  { name: 'c172-vabb-partly', plan: { aircraftId: 'c172', airportId: 'VABB', weatherId: 'partly', hour: 15.5, mode: 'free', taskId: null }, cameras: ['chase'] },
]

for (const sc of SCENARIOS) {
  if (only && !sc.name.includes(only)) continue
  await page.goto(URL, { waitUntil: 'domcontentloaded' })
  await page.evaluate((p) => {
    localStorage.setItem('skyforge.plan.v1', JSON.stringify(p))
    localStorage.setItem('skyforge.settings.v1', JSON.stringify({ quality: 'low', adaptiveResolution: true, masterVolume: 0, engineVolume: 0, windVolume: 0, warningVolume: 0 }))
  }, sc.plan)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  await page.locator('.topbar-fly').click()
  await page.waitForTimeout(450)
  await page.locator('.topbar-fly').click()
  await page.waitForSelector('.sim-ui', { timeout: 20000 })
  await page.waitForTimeout(3500)
  for (const cam of sc.cameras) {
    await page.evaluate((mode) => {
      const sim = window.__skyforgeSim
      sim.setCamera(mode)
      // finish the blend immediately for a clean still
      sim.camBlend = 1
    }, cam)
    await page.waitForTimeout(2600)
    const info = await page.evaluate(() => {
      const sim = window.__skyforgeSim
      const s = sim.getSnapshot()
      return { cam: sim.cameraMode, ias: Math.round(s.ias), alt: Math.round(s.altitude), time: sim.hour.toFixed(2), fps: sim.fps.toFixed(1), tod: sim.world.state.isNight ? 'night' : 'day', weather: sim.world.weather.id }
    })
    const file = `${OUT}/vis-${sc.name}-${cam}.png`
    await page.screenshot({ path: file })
    console.log(sc.name, cam, JSON.stringify(info), '->', file)
  }
}
console.log('errors', errors.length, errors.slice(0, 3).join(' || '))
await browser.close()
