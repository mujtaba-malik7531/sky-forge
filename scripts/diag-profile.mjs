// Scene profile: where do draw calls, triangles and geometries come from?
import { chromium } from 'playwright-core'

const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const scenarios = [
  { name: 'c172-vaid-low', plan: { aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 13.5, mode: 'free', taskId: null }, settings: { quality: 'low', adaptiveResolution: false, masterVolume: 0, engineVolume: 0, environmentVolume: 0, cockpitVolume: 0, effectsVolume: 0, warningVolume: 0 } },
  { name: 'c172-vaid-high', plan: { aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 13.5, mode: 'free', taskId: null }, settings: { quality: 'high', adaptiveResolution: false, masterVolume: 0, engineVolume: 0, environmentVolume: 0, cockpitVolume: 0, effectsVolume: 0, warningVolume: 0 } },
  { name: 'b737-vaid-high', plan: { aircraftId: 'b737', airportId: 'VAID', weatherId: 'rain', hour: 20.5, mode: 'free', taskId: null }, settings: { quality: 'high', adaptiveResolution: false, masterVolume: 0, engineVolume: 0, environmentVolume: 0, cockpitVolume: 0, effectsVolume: 0, warningVolume: 0 } },
  { name: 'b737-vabb-high', plan: { aircraftId: 'b737', airportId: 'VABB', weatherId: 'storm', hour: 13.5, mode: 'free', taskId: null }, settings: { quality: 'high', adaptiveResolution: false, masterVolume: 0, engineVolume: 0, environmentVolume: 0, cockpitVolume: 0, effectsVolume: 0, warningVolume: 0 } },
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
  await page.waitForTimeout(800)
  await page.locator('.topbar-fly').click()
  await page.waitForTimeout(300)
  await page.locator('.topbar-fly').click()
  await page.waitForSelector('.sim-ui', { timeout: 20000 })
  await page.waitForTimeout(2200)
  const info = await page.evaluate(() => {
    const sim = window.__skyforgeSim
    const r = sim.renderer
    r.render(sim.scene, sim.camera)
    const counts = {}
    const tris = {}
    const add = (key, o) => {
      counts[key] = (counts[key] || 0) + 1
      const g = o.geometry
      let n = 0
      if (g) {
        const count = g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0
        n = Math.floor(count / 3) * (o.isInstancedMesh ? o.count : o.isPoints ? 0 : 1)
      }
      tris[key] = (tris[key] || 0) + n
    }
    const classify = (o) => {
      let p = o
      const chain = []
      while (p) { if (p.name) chain.push(p.name); p = p.parent }
      if (o.isSprite) return 'cloud-sprites'
      if (o.isInstancedMesh) {
        if (chain.includes('airport')) return 'airport-instanced'
        return 'instanced:' + (o.geometry?.type || '?')
      }
      if (o.isPoints) return 'points:' + (o.geometry?.attributes?.color ? 'colored' : 'plain') + ':' + (o.material?.size ?? '')
      if (chain.includes('airport')) return 'airport-mesh:' + (o.name || 'unnamed')
      const g = o.geometry?.type || '?'
      if (g === 'PlaneGeometry' && o.geometry?.parameters?.width === 3000) return 'terrain-chunk'
      if (chain.some((c) => c.startsWith('aircraft') || c.includes('Cessna') || c.includes('Boeing') || c.includes('F-16'))) return 'aircraft'
      return 'mesh:' + g
    }
    sim.scene.traverse((o) => {
      if (!o.visible || (!o.isMesh && !o.isSprite && !o.isPoints)) return
      if (o.isMesh && o.material && o.material.visible === false) return
      add(classify(o), o)
    })
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 18)
    const render = { calls: r.info.render.calls, triangles: r.info.render.triangles, points: r.info.render.points, geometries: r.info.memory.geometries, textures: r.info.memory.textures, programs: r.info.programs?.length ?? 0 }
    const topTris = Object.entries(tris).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, v])
    return { render, objects: sorted, topTris, sceneChildren: sim.scene.children.map((c) => c.type + (c.name ? ':' + c.name : '')) }
  })
  console.log(sc.name, JSON.stringify(info))
  if (errors.length) console.log('  errors:', errors.join(' | '))
  await context.close()
}
await browser.close()
