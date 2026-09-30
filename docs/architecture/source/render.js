// Re-renders architecture.html to ../system-architecture.png.
// Usage (from repo root): node docs/architecture/source/render.js
const path = require('path')
const { pathToFileURL } = require('url')
const { chromium } = require(path.resolve(__dirname, '../../../node_modules/playwright'))

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1800, height: 1240 } })
  await page.goto(pathToFileURL(path.join(__dirname, 'architecture.html')).href)
  await page.screenshot({ path: path.join(__dirname, '..', 'system-architecture.png'), fullPage: true })
  await browser.close()
  console.log('wrote docs/architecture/system-architecture.png')
})()
