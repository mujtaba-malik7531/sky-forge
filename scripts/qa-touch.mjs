import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT = resolve('qa')
mkdirSync(OUT, { recursive: true })
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const PLAN = JSON.stringify({ aircraftId: 'c172', airportId: 'VAID', weatherId: 'clear', hour: 10, mode: 'free', taskId: null })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'],
})

const errors = []

async function open(viewport, label, mobile = true) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true, isMobile: mobile })
  await context.addInitScript((p) => {
    localStorage.setItem('skyforge.plan.v1', p)
    localStorage.setItem('skyforge.settings.v1', JSON.stringify({ quality: 'low', adaptiveResolution: false, masterVolume: 0, engineVolume: 0, windVolume: 0, warningVolume: 0 }))
  }, PLAN)
  const page = await context.newPage()
  page.on('console', (m) => { if (m.type() === 'error') { errors.push(`${label}: ${m.text()}`); console.log('[console error]', m.text().slice(0, 200)) } })
  page.on('pageerror', (e) => { errors.push(`${label}: ${e.message}`); console.log('[pageerror]', e.message.slice(0, 200)) })
  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  await page.locator('.topbar-fly').click()
  await page.waitForTimeout(600)
  const fly2 = page.locator('.topbar-fly')
  if (await fly2.count()) await fly2.click()
  await page.waitForSelector('.sim-ui', { timeout: 20000 })
  await page.waitForTimeout(3200)
  return { context, page, cdp: { mouse: page.mouse } }
}

// Pointer events (mouse in headless Chrome) drive the same handlers as touch on the virtual controls.
const touch = async (cdp, type, pts) => {
  const p = pts[0]
  if (type === 'touchStart') { await cdp.mouse.move(p.x, p.y); await cdp.mouse.down() }
  else if (type === 'touchMove') await cdp.mouse.move(p.x, p.y, { steps: 4 })
  else if (type === 'touchEnd') await cdp.mouse.up()
}
const center = (b) => ({ x: b.x + (b.width ?? b.w) / 2, y: b.y + (b.height ?? b.h) / 2 })

/* ------------------------- Landscape phone: interaction ------------------------- */
{
  const { context, page, cdp } = await open({ width: 844, height: 390 }, 'landscape')
  const layout = await page.evaluate(() => {
    const r = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), display: cs.display, vis: cs.visibility } }
    const overlap = (a, b) => a && b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
    const dock = r('.sim-dock'), stick = r('.touch-stick'), thr = r('.touch-throttle'), cluster = r('.touch-cluster'), hud = r('.sim-top-center'), status = r('.sim-status'), quick = r('.sim-quickbar')
    return {
      compact: document.querySelector('.sim-ui')?.classList.contains('is-compact'),
      coarse: matchMedia('(pointer: coarse)').matches,
      touchLayer: r('.touch-layer'), systems: r('.systems'), minimap: r('.minimap'), dock, stick, thr, cluster, hud, status, quick,
      overlaps: { dockStick: overlap(dock, stick), dockThr: overlap(dock, thr), dockCluster: overlap(dock, cluster), hudStatus: overlap(hud, status), hudQuick: overlap(hud, quick), dockHud: overlap(dock, hud), docClientW: document.documentElement.scrollWidth, winW: innerWidth },
    }
  })
  console.log('landscape layout', JSON.stringify(layout))
  await page.screenshot({ path: `${OUT}/touch-01-landscape.png` })

  /* Virtual yoke: drag down-right */
  const stick = center(layout.stick)
  await touch(cdp, 'touchStart', [{ x: stick.x, y: stick.y }])
  await touch(cdp, 'touchMove', [{ x: stick.x + 18, y: stick.y + 30 }])
  await page.waitForTimeout(1400)
  let axes = await page.evaluate(() => window.__skyforgeSim.input.getAxes())
  let knob = await page.evaluate(() => { const k = document.querySelector('.stick-knob'); return { transform: k?.style.transform, active: document.querySelector('.touch-stick')?.classList.contains('is-active') } })
  console.log('yoke held', JSON.stringify({ axes: { pitch: +axes.pitch.toFixed(2), roll: +axes.roll.toFixed(2), yaw: +axes.yaw.toFixed(2) }, knob, pitchDeg: +(await page.evaluate(() => window.__skyforgeSim.getSnapshot().pitch)).toFixed(2) }))
  await page.screenshot({ path: `${OUT}/touch-02-yoke-held.png` })
  await touch(cdp, 'touchEnd', [])
  await page.waitForTimeout(1000)
  axes = await page.evaluate(() => window.__skyforgeSim.input.getAxes())
  knob = await page.evaluate(() => document.querySelector('.stick-knob')?.style.transform)
  console.log('yoke released', JSON.stringify({ axes: { pitch: +axes.pitch.toFixed(2), roll: +axes.roll.toFixed(2) }, knob }))

  /* Yaw right pad hold */
  const yawBtn = center(await page.locator('.touch-round').last().boundingBox())
  await touch(cdp, 'touchStart', [{ x: yawBtn.x, y: yawBtn.y }])
  await page.waitForTimeout(900)
  axes = await page.evaluate(() => window.__skyforgeSim.input.getAxes())
  console.log('yaw right held -> yaw', +axes.yaw.toFixed(2), 'active:', await page.evaluate(() => document.querySelector('.touch-round.is-active')?.getAttribute('aria-label')))
  await touch(cdp, 'touchEnd', [])
  await page.waitForTimeout(900)
  axes = await page.evaluate(() => window.__skyforgeSim.input.getAxes())
  console.log('yaw released -> yaw', +axes.yaw.toFixed(2))

  /* Throttle drag to ~80% */
  const tb = layout.thr
  const ty = tb.y + 10 + (tb.h - 20) * 0.2
  await touch(cdp, 'touchStart', [{ x: tb.x + tb.w / 2, y: tb.y + tb.h * 0.7 }])
  await touch(cdp, 'touchMove', [{ x: tb.x + tb.w / 2, y: ty }])
  await page.waitForTimeout(500)
  await touch(cdp, 'touchEnd', [])
  await page.waitForTimeout(600)
  const thr = await page.evaluate(() => { const s = window.__skyforgeSim.getSnapshot(); return { throttle: +s.throttle.toFixed(2), label: document.querySelector('.touch-thr-val')?.textContent } })
  console.log('throttle drag ->', JSON.stringify(thr))

  /* System buttons */
  const btnState = () => page.evaluate(() => {
    const s = window.__skyforgeSim.getSnapshot()
    return { gear: +s.gear.toFixed(2), flapIndex: s.flapIndex, brakeOn: s.brakeOn, cam: document.querySelector('.sim-status .status-meta span')?.textContent?.trim(), btns: [...document.querySelectorAll('.touch-btn')].map((b) => b.textContent.replace(/\s+/g, ' ').trim() + (b.classList.contains('is-on') ? '*' : '')) }
  })
  console.log('buttons before', JSON.stringify(await btnState()))
  const clickBtn = async (re) => {
    const loc = page.locator('.touch-btn', { hasText: re }).first()
    const b = await loc.boundingBox()
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
    await page.waitForTimeout(500)
  }
  await clickBtn(/Flaps Down/i)
  await clickBtn(/Gear/i)
  await clickBtn(/Brake/i)
  const afterBtns = await btnState()
  console.log('after FLAPS DN / GEAR / BRAKE', JSON.stringify(afterBtns))
  console.log('button attrs', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.touch-btn')].map((b) => `${b.textContent.replace(/\s+/g, ' ').trim()}:${b.disabled ? 'disabled' : 'enabled'}:${getComputedStyle(b).opacity}`))))
  await page.screenshot({ path: `${OUT}/touch-08-cluster.png`, clip: { x: 285, y: 285, width: 280, height: 100 } })
  await clickBtn(/Camera/i)
  const afterCam = await btnState()
  console.log('after CAM', JSON.stringify({ cam: afterCam.cam }))
  await page.waitForTimeout(2500)
  console.log('gear transit', JSON.stringify(await btnState()))
  await page.screenshot({ path: `${OUT}/touch-03-after-buttons.png` })

  /* Pause overlay on mobile + resume */
  await page.locator('.sim-quickbar .qbtn-pause').click()
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/touch-04-pause.png` })
  const pause = await page.evaluate(() => {
    const c = document.querySelector('.pause-card')?.getBoundingClientRect()
    const touchLayer = document.querySelector('.touch-layer')
    return { pauseCard: !!c, rect: c ? { x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.width), h: Math.round(c.height) } : null, touchDisplay: touchLayer ? getComputedStyle(touchLayer).display : null, overflowY: document.querySelector('.pause-card') ? getComputedStyle(document.querySelector('.pause-card')).overflowY : null }
  })
  console.log('pause', JSON.stringify(pause))
  await page.locator('.pause-resume').click()
  await page.waitForTimeout(700)
  console.log('resumed, paused =', await page.evaluate(() => window.__skyforgeSim.physicsPaused))

  /* Portrait reposition of same instance via viewport resize */
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(1600)
  const portrait = await page.evaluate(() => {
    const r = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } }
    const overlap = (a, b) => a && b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
    const dock = r('.sim-dock'), stick = r('.touch-stick'), thr = r('.touch-throttle'), cluster = r('.touch-cluster'), hud = r('.sim-top-center'), status = r('.sim-status'), quick = r('.sim-quickbar')
    return { compact: document.querySelector('.sim-ui')?.classList.contains('is-compact'), dock, stick, thr, cluster, hud, status, quick, touchLayer: r('.touch-layer'), overlaps: { dockStick: overlap(dock, stick), dockThr: overlap(dock, thr), dockCluster: overlap(dock, cluster), hudStatus: overlap(hud, status), hudQuick: overlap(hud, quick), dockHud: overlap(dock, hud) }, docW: document.documentElement.scrollWidth, winW: innerWidth, winH: innerHeight }
  })
  console.log('portrait layout', JSON.stringify(portrait))
  console.log('portrait buttons', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.touch-btn')].map((b) => `${b.textContent.replace(/\s+/g, ' ').trim()}:${b.disabled ? 'disabled' : 'enabled'}`))))
  await page.screenshot({ path: `${OUT}/touch-05-portrait.png` })
  await page.screenshot({ path: `${OUT}/touch-09-portrait-bottom.png`, clip: { x: 0, y: 640, width: 390, height: 204 } })
  await context.close()
}

/* ------------------------------- Tablet portrait ------------------------------- */
{
  const { context, page } = await open({ width: 820, height: 1180 }, 'tablet')
  const info = await page.evaluate(() => ({
    compact: document.querySelector('.sim-ui')?.classList.contains('is-compact'),
    touch: !!document.querySelector('.touch-layer'),
    dock: (() => { const b = document.querySelector('.sim-dock')?.getBoundingClientRect(); return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null })(),
    stick: (() => { const b = document.querySelector('.touch-stick')?.getBoundingClientRect(); return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null })(),
    docW: document.documentElement.scrollWidth, winW: innerWidth,
  }))
  console.log('tablet 820x1180', JSON.stringify(info))
  await page.screenshot({ path: `${OUT}/touch-06-tablet.png` })
  await context.close()
}

/* ------------------------- Short landscape phone (640x360) ------------------------- */
{
  const { context, page } = await open({ width: 640, height: 360 }, 'small')
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/touch-07-640x360.png` })
  const info = await page.evaluate(() => ({
    compact: document.querySelector('.sim-ui')?.classList.contains('is-compact'),
    dock: (() => { const b = document.querySelector('.sim-dock')?.getBoundingClientRect(); return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null })(),
    stick: (() => { const b = document.querySelector('.touch-stick')?.getBoundingClientRect(); return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null })(),
    thr: (() => { const b = document.querySelector('.touch-throttle')?.getBoundingClientRect(); return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null })(),
    cluster: (() => { const b = document.querySelector('.touch-cluster')?.getBoundingClientRect(); return b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null })(),
    docW: document.documentElement.scrollWidth, winW: innerWidth,
  }))
  console.log('small 640x360', JSON.stringify(info))
  await context.close()
}

console.log('errors', errors.length, errors.join(' || ').slice(0, 500))
await browser.close()
