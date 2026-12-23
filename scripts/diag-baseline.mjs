import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa', 'diag')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'

const scenarios = [
  { name: 'c172-vaid-low', plan: { aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 13.5, mode: 'free', taskId: null }, settings: { quality: 'low', adaptiveResolution: false, masterVolume: 0, engineVolume: 0, windVolume: 0, warningVolume: 0 } },
  { name: 'c172-vaid-high', plan: { aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 13.5, mode: 'free', taskId: null }, settings: { quality: 'high', adaptiveResolution: false, masterVolume: 0, engineVolume: 0, windVolume: 0, warningVolume: 0 } },
  { name: 'f16-vaid-low', plan: { aircraftId: 'f16', airportId: 'VAID', weatherId: 'clear', hour: 13.5, mode: 'free', taskId: null }, settings: { quality: 'low', adaptiveResolution: false, masterVolume: 0, engineVolume: 0, windVolume: 0, warningVolume: 0 } },
  { name: 'b737-vaid-low', plan: { aircraftId: 'b737', airportId: 'VAID', weatherId: 'clear', hour: 13.5, mode: 'free', taskId: null }, settings: { quality: 'low', adaptiveResolution: false, masterVolume: 0, engineVolume: 0, windVolume: 0, warningVolume: 0 } },
]

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'],
})

for (const sc of scenarios) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 520 }, deviceScaleFactor: 1 })
  await context.addInitScript(([plan, settings]) => {
    localStorage.setItem('skyforge.plan.v1', plan)
    localStorage.setItem('skyforge.settings.v1', settings)
  }, [JSON.stringify(sc.plan), JSON.stringify(sc.settings)])
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)))
  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  await page.locator('.topbar-fly').click()
  await page.waitForTimeout(500)
  await page.locator('.topbar-fly').click()
  await page.waitForSelector('.sim-ui', { timeout: 20000 })
  await page.waitForTimeout(2500)

  const result = await page.evaluate(async () => {
    const sim = window.__skyforgeSim
    if (!sim) return { error: 'no sim hook' }
    // Sample physics every animation frame for 3.5s of wall time
    const samples = []
    const frameTimes = []
    let last = performance.now()
    const t0 = last
    const startHead = sim.physics.position.clone()
    const startRpm = sim.physics.rpm
    await new Promise((res) => {
      const loop = (now) => {
        frameTimes.push(now - last)
        last = now
        const p = sim.physics.position
        const v = sim.physics.velocity
        const a = sim.physics.angularVelocity
        const s = sim.getSnapshot()
        samples.push({ t: now - t0, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, wx: a.x, wy: a.y, wz: a.z, agl: s.agl, vs: s.vs, ias: s.ias, pitch: s.pitch, roll: s.roll, onGround: s.onGround, rpm: s.rpm, brake: s.parkingBrake })
        if (now - t0 < 3500) requestAnimationFrame(loop)
        else res()
      }
      requestAnimationFrame(loop)
    })
    const maxDelta = (key) => {
      let m = 0
      for (let i = 1; i < samples.length; i++) m = Math.max(m, Math.abs(samples[i][key] - samples[i - 1][key]))
      return m
    }
    const info = sim.renderer.info
    const ft = frameTimes.slice(2).sort((a, b) => a - b)
    const pct = (q) => ft[Math.min(ft.length - 1, Math.floor(ft.length * q))] ?? 0
    const lastS = samples[samples.length - 1]
    const firstS = samples[0]
    const totalT = (lastS.t - firstS.t) / 1000
    return {
      frames: samples.length,
      avgFps: +(samples.length / totalT).toFixed(2),
      frameMsMedian: +pct(0.5).toFixed(2),
      frameMsP95: +pct(0.95).toFixed(2),
      frameMsMax: +Math.max(...ft).toFixed(2),
      motion: {
        dx: +(lastS.x - startHead.x).toFixed(3),
        dy: +(lastS.y - startHead.y).toFixed(4),
        dz: +(lastS.z - startHead.z).toFixed(3),
        speedEnd: +(Math.hypot(lastS.vx, lastS.vz)).toFixed(3),
        rpmStart: +startRpm.toFixed(0),
        rpmEnd: +lastS.rpm.toFixed(0),
      },
      jitterPerRenderFrame: {
        maxDx: +maxDelta('x').toFixed(5),
        maxDy: +maxDelta('y').toFixed(5),
        maxDz: +maxDelta('z').toFixed(5),
        maxVy: +maxDelta('vy').toFixed(4),
        rangeAgl: +(Math.max(...samples.map((s) => s.agl)) - Math.min(...samples.map((s) => s.agl))).toFixed(4),
        rangeVs: +(Math.max(...samples.map((s) => s.vs)) - Math.min(...samples.map((s) => s.vs))).toFixed(2),
        rangePitch: +(Math.max(...samples.map((s) => s.pitch)) - Math.min(...samples.map((s) => s.pitch))).toFixed(4),
        rangeRoll: +(Math.max(...samples.map((s) => s.roll)) - Math.min(...samples.map((s) => s.roll))).toFixed(4),
        maxW: +Math.max(...samples.map((s) => Math.hypot(s.wx, s.wy, s.wz))).toFixed(4),
      },
      render: {
        calls: info.render.calls,
        triangles: info.render.triangles,
        points: info.render.points,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        programs: info.programs?.length ?? 0,
      },
      last: { ias: +lastS.ias.toFixed(2), onGround: lastS.onGround, brake: lastS.brake, y: +lastS.y.toFixed(3), x: +lastS.x.toFixed(2), z: +lastS.z.toFixed(2) },
    }
  })
  console.log(sc.name, JSON.stringify(result))
  if (errors.length) console.log('  errors:', errors.join(' | '))
  await context.close()
}
await browser.close()
