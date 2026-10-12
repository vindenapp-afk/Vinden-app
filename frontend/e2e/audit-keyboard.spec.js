import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'

/**
 * Opt-in keyboard / focus / reduced-motion / reflow audit (companion to
 * audit-responsive.spec.js). Not part of the regular e2e run:
 *
 *   AUDIT=1 E2E_EMAIL=... npx playwright test e2e/audit-keyboard.spec.js
 *
 * Per route it records:
 *  - pointer-only controls: elements that look clickable (cursor:pointer) but
 *    cannot receive keyboard focus and have no focusable ancestor;
 *  - tab traversal: how many stops, stops with no visible focus indicator, and
 *    whether focus gets stuck;
 *  - motion: elements still animating / transitioning under
 *    prefers-reduced-motion: reduce;
 *  - reflow at 640 px (a 1280 px window at 200 % zoom) and at 320 px (400 %).
 * Findings are written as JSON for a human to triage.
 */
const EMAIL = process.env.E2E_EMAIL || 'admin@hatch.local'
const PASSWORD = process.env.E2E_PASSWORD || 'devpass123'
const OUT = process.env.AUDIT_OUT || path.resolve('../.local/audit-keyboard.json')
const ROUTES = [
  '/home', '/search', '/notifications', '/messages', '/community', '/events', '/jobs',
  '/work', '/profile', '/profile/edit', '/connections', '/settings', '/settings/privacy',
  '/settings/notifications', '/posts/new', '/host-event',
]

test.skip(!process.env.AUDIT, 'opt-in audit: set AUDIT=1')

function pointerOnly() {
  const focusable = (el) =>
    el.matches('a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex]:not([tabindex="-1"]),[contenteditable=true]')
  const out = []
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect()
    if (r.width < 4 || r.height < 4) continue
    const cs = getComputedStyle(el)
    if (cs.cursor !== 'pointer' || cs.visibility === 'hidden' || cs.display === 'none') continue
    if (el.closest('a[href],button,[role=button],[role=tab],[role=menuitem],label,select,summary,[tabindex]:not([tabindex="-1"])')) continue
    if (focusable(el)) continue
    out.push(el.tagName.toLowerCase() + (typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (el.innerText || '').trim().slice(0, 28).replace(/\s+/g, ' ') + '"')
    if (out.length >= 15) break
  }
  return out
}

function describe(el) {
  if (!el) return null
  const cs = getComputedStyle(el)
  const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none')
  return {
    tag: el.tagName.toLowerCase() + (el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : '') + ' "' + (el.innerText || el.value || '').trim().slice(0, 24).replace(/\s+/g, ' ') + '"',
    ring: !!ring,
  }
}

function motion() {
  const moving = []
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el)
    const anim = cs.animationName !== 'none' && parseFloat(cs.animationDuration) > 0.01
    const trans = parseFloat(cs.transitionDuration) > 0.01 && cs.transitionProperty !== 'none'
    if (anim || trans) moving.push((el.className?.toString?.() || el.tagName).slice(0, 50) + (anim ? ' anim:' + cs.animationName : ' trans:' + cs.transitionProperty.slice(0, 20)))
  }
  return { count: moving.length, sample: moving.slice(0, 5) }
}

test('keyboard, motion and reflow audit', async ({ page }) => {
  test.setTimeout(20 * 60_000)
  await page.goto('/')
  await page.getByLabel('Email', { exact: true }).fill(EMAIL)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(page.getByRole('button', { name: /Add New/ })).toBeVisible({ timeout: 15_000 })

  const results = []
  for (const route of ROUTES) {
    await page.setViewportSize({ width: 390, height: 800 })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto(route)
    await page.waitForLoadState('networkidle').catch(() => {})
    await page.waitForTimeout(250)

    const entry = { route }
    entry.pointerOnly = await page.evaluate(pointerOnly)
    entry.motionDefault = await page.evaluate(motion)

    // Tab traversal
    await page.evaluate(() => document.activeElement?.blur?.())
    const stops = []
    let stuck = false
    for (let i = 0; i < 70; i++) {
      await page.keyboard.press('Tab')
      const d = await page.evaluate(`(${describe.toString()})(document.activeElement === document.body ? null : document.activeElement)`)
      if (!d) break
      if (stops.length && stops[stops.length - 1].tag === d.tag) {
        if (stops.slice(-3).every((s) => s.tag === d.tag)) { stuck = true; break }
      }
      stops.push(d)
    }
    entry.tabStops = stops.length
    entry.noFocusRing = stops.filter((s) => !s.ring).map((s) => s.tag).slice(0, 8)
    entry.stuck = stuck

    // Reduced motion
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForTimeout(100)
    entry.motionReduced = await page.evaluate(motion)

    // Reflow
    for (const w of [640, 320]) {
      await page.setViewportSize({ width: w, height: 800 })
      await page.waitForTimeout(120)
      entry['overflow' + w] = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    }
    results.push(entry)
  }

  // Escape closes the primary overflow menu and returns focus to its trigger
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/home')
  await page.waitForLoadState('networkidle').catch(() => {})
  const trigger = page.getByRole('button', { name: /more|options|menu/i }).first()
  let dialogCheck = { skipped: true }
  if (await trigger.count()) {
    await trigger.focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(200)
    const opened = await page.locator('[role=menu],[role=dialog]').count()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    const closed = (await page.locator('[role=menu],[role=dialog]').count()) === 0
    const returned = await trigger.evaluate((el) => el === document.activeElement)
    dialogCheck = { opened: opened > 0, closedOnEscape: closed, focusReturned: returned }
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), results, dialogCheck }, null, 1))
  console.log('wrote', OUT)
})
