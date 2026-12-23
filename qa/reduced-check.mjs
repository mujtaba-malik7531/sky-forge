import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const state = await page.evaluate(() => {
  const reveals = Array.from(document.querySelectorAll('.home [data-reveal]'))
  const hidden = reveals.filter((el) => Number(getComputedStyle(el).opacity) < 0.99).length
  const heroCopy = document.querySelector('.hero-copy')
  const media = document.querySelector('.hero-scene .scene-media')
  return {
    reveals: reveals.length,
    hidden,
    heroOpacity: getComputedStyle(heroCopy).opacity,
    heroAnim: getComputedStyle(document.querySelector('.hero-title')).animationName,
    mediaTransform: getComputedStyle(media).transform,
  }
})
console.log('reduced motion:', JSON.stringify(state), 'errors:', errors.length)
await browser.close()
