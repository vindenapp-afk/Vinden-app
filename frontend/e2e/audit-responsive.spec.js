import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'

/**
 * Opt-in design/responsive/accessibility audit — NOT part of the regular e2e run.
 *
 *   AUDIT=1 AUDIT_AXE=<path to axe.min.js> E2E_EMAIL=... npx playwright test e2e/audit-responsive.spec.js
 *
 * For every static route at 8 viewports it records horizontal overflow,
 * elements poking past the viewport, tap-target sizes, controls with no
 * accessible name, images without alt, unlabeled inputs, heading structure and
 * console errors; and (when AUDIT_AXE is set) an axe-core scan at phone and
 * desktop widths. Results are written as JSON — it asserts nothing about them,
 * a human triages the report.
 */
const EMAIL = process.env.E2E_EMAIL || 'admin@hatch.local'
const PASSWORD = process.env.E2E_PASSWORD || 'devpass123'
const OUT = process.env.AUDIT_OUT || path.resolve('../.local/audit-results.json')
const AXE = process.env.AUDIT_AXE

const VIEWPORTS = [320, 375, 390, 430, 768, 1024, 1280, 1440]
const AXE_WIDTHS = new Set([390, 1280])
const ROUTES = [
  '/home', '/search', '/notifications', '/messages', '/community', '/community/new',
  '/events', '/host-event', '/jobs', '/jobs/preferences', '/work', '/work/new',
  '/profile', '/profile/edit', '/profile/edit/skills', '/connections', '/settings',
  '/settings/account', '/settings/privacy', '/settings/notifications', '/settings/security',
  '/company/new/form', '/posts/new', '/write-a-blog',
]

test.skip(!process.env.AUDIT, 'opt-in audit: set AUDIT=1')

/** Runs inside the page. Returns plain, serialisable findings. */
function inspectPage() {
  const vw = window.innerWidth
  const vis = (el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
  }
  const label = (el) =>
    (el.tagName.toLowerCase() +
      (el.id ? '#' + el.id : '') +
      (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') +
      ' "' + (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30) + '"')
  const inHScroller = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX
      if ((ox === 'auto' || ox === 'scroll' || ox === 'hidden') && p.scrollWidth > p.clientWidth) return true
    }
    return false
  }

  const out = {
    docOverflowPx: Math.max(0, document.documentElement.scrollWidth - vw),
    offscreen: [],
    smallTargets: [],
    unnamed: [],
    imgNoAlt: 0,
    unlabeledInputs: [],
    h1: document.querySelectorAll('h1').length,
    headings: [...document.querySelectorAll('h1,h2,h3,h4')].map((h) => +h.tagName[1]),
  }

  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el)) continue
    const r = el.getBoundingClientRect()
    if (r.right > vw + 1 && !inHScroller(el) && out.offscreen.length < 8) out.offscreen.push(label(el) + ` right=${Math.round(r.right)}`)
  }

  const interactive = document.querySelectorAll('button, a[href], [role=button], [role=tab], input:not([type=hidden]), select, textarea, [role=switch], [role=checkbox]')
  for (const el of interactive) {
    if (!vis(el)) continue
    const r = el.getBoundingClientRect()
    if ((r.width < 44 || r.height < 44) && out.smallTargets.length < 400)
      out.smallTargets.push({ el: label(el), w: Math.round(r.width), h: Math.round(r.height) })

    const isInput = ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)
    const name =
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      (el.getAttribute('aria-labelledby') && document.getElementById(el.getAttribute('aria-labelledby'))?.innerText) ||
      (isInput ? (el.labels && el.labels[0] && el.labels[0].innerText) || el.getAttribute('placeholder') : '') ||
      (el.innerText || '').trim() ||
      el.querySelector('img[alt]:not([alt=""])')?.getAttribute('alt') ||
      (el.querySelector('svg title') && 'svg-title')
    if (!name) (isInput ? out.unlabeledInputs : out.unnamed).push(label(el))
  }
  out.imgNoAlt = [...document.querySelectorAll('img')].filter((i) => vis(i) && !i.hasAttribute('alt')).length
  return out
}

test('responsive + accessibility audit', async ({ page }) => {
  test.setTimeout(30 * 60_000)
  await page.goto('/')
  await page.getByLabel('Email', { exact: true }).fill(EMAIL)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(page.getByRole('button', { name: /Add New/ })).toBeVisible({ timeout: 15_000 })

  const results = []
  const consoleErrors = []
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text().slice(0, 160)))
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message.slice(0, 160)))
  const axeSource = AXE && fs.existsSync(AXE) ? fs.readFileSync(AXE, 'utf8') : null

  for (const route of ROUTES) {
    // One navigation per route; widths are applied by resizing the same page, so
    // the audit does not trip the API rate limiter and the data stays loaded.
    consoleErrors.length = 0
    const apiCalls = []
    const onReq = (req) => req.url().includes('/api/v1/') && apiCalls.push(req.method() + ' ' + new URL(req.url()).pathname)
    page.on('request', onReq)
    await page.setViewportSize({ width: 390, height: 800 })
    const t0 = Date.now()
    await page.goto(route)
    await page.waitForLoadState('networkidle').catch(() => {})
    const settledMs = Date.now() - t0
    page.off('request', onReq)
    const loadErrors = [...consoleErrors]

    for (const width of VIEWPORTS) {
      await page.setViewportSize({ width, height: width < 768 ? 800 : 900 })
      await page.waitForTimeout(150)
      const info = await page.evaluate(inspectPage)
      const entry = { route, width, ...info }
      if (width === 390) Object.assign(entry, { apiCalls, settledMs, consoleErrors: loadErrors })
      if (axeSource && AXE_WIDTHS.has(width)) {
        await page.evaluate(axeSource)
        entry.axe = await page.evaluate(async () => {
          const r = await window.axe.run(document, { resultTypes: ['violations'] })
          return r.violations.map((v) => ({
            id: v.id, impact: v.impact, count: v.nodes.length,
            sample: v.nodes.slice(0, 2).map((n) => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\n')[1]?.trim()),
          }))
        })
      }
      results.push(entry)
    }
    await page.waitForTimeout(400)
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), results }, null, 1))
  console.log(`wrote ${results.length} samples -> ${OUT}`)
})
