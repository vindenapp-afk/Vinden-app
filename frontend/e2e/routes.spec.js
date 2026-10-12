import { test, expect } from '@playwright/test'

const EMAIL = process.env.E2E_EMAIL || 'admin@hatch.local'
const PASSWORD = process.env.E2E_PASSWORD || 'devpass123'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Email', { exact: true }).fill(EMAIL)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(page.getByRole('button', { name: /Add New/ })).toBeVisible({ timeout: 15_000 })
})

// Every top-level route: it must render without hitting an error boundary and
// without an unhandled page error. Detail routes resolve a real id first.
const STATIC_ROUTES = [
  '/home', '/search', '/notifications', '/messages',
  '/community', '/community/new',
  '/events', '/events/all/hatch', '/host-event',
  '/jobs', '/jobs/preferences',
  '/work', '/work/new', '/work/analytics',
  '/profile', '/profile/edit', '/profile/edit/experience', '/profile/edit/education', '/profile/edit/skills',
  '/connections',
  '/settings', '/settings/account', '/settings/privacy', '/settings/notifications',
  '/settings/security', '/settings/data-legal',
  '/company/new', '/company/new/form',
  '/posts/new', '/write-a-blog',
]

test('every static route renders without an error boundary', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 393, height: 852 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))

  const broken = []
  for (const route of STATIC_ROUTES) {
    await page.goto(route)
    await page.waitForLoadState('networkidle').catch(() => {})
    await page.waitForTimeout(150) // gentle pacing so we don't self-inflict 429s
    const bodyText = await page.locator('body').innerText().catch(() => '')
    await page.screenshot({ path: `../.local/design-pass/web${route.replaceAll('/', '-')}.png`, fullPage: true })
    const hitBoundary =
      /Something went wrong|Failed to load this screen|Cannot read propert|is not a function|Minified React error/i.test(
        bodyText,
      )
    if (hitBoundary || bodyText.trim().length < 5) broken.push(`${route} :: ${bodyText.slice(0, 120)}`)
  }

  console.log('pageerrors:', errors)
  expect(broken, `broken routes:\n${broken.join('\n')}`).toEqual([])
  expect(errors, `page errors:\n${errors.join('\n')}`).toEqual([])
})

test('dynamic detail routes render for a real record', async ({ page }) => {
  // Pull a real id per domain from the API using the app's own token.
  const token = await page.evaluate(() => localStorage.getItem('hatch:auth-token'))
  const api = async (p) => {
    const r = await page.request.get(`${process.env.E2E_API_URL || "http://localhost:3000/api/v1"}${p}`, {
      headers: { authorization: `Bearer ${token}` },
    })
    return r.ok() ? r.json() : null
  }

  const feed = await api('/feed/home')
  const communities = await api('/communities/recommended')
  const events = await api('/events?scope=discover&chip=all')
  const jobs = await api('/jobs')
  const works = await api('/works/feed?scope=discover')

  const targets = [
    feed?.items?.[0] && `/posts/${feed.items[0].id}`,
    feed?.items?.[0] && `/posts/${feed.items[0].id}/comments`,
    communities?.communities?.[0] && `/community/${communities.communities[0].id}`,
    events?.items?.[0] && `/events/${events.items[0].eventId}`,
    jobs?.items?.[0] && `/jobs/${jobs.items[0].jobId}`,
    works?.items?.[0] && `/work/${works.items[0].id}`,
  ].filter(Boolean)

  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const broken = []
  for (const route of targets) {
    await page.goto(route)
    await page.waitForLoadState('networkidle').catch(() => {})
    const t = await page.locator('body').innerText().catch(() => '')
    if (/Something went wrong|Failed to load|Cannot read propert|is not a function/i.test(t) || t.trim().length < 5) {
      broken.push(`${route} :: ${t.slice(0, 120)}`)
    }
  }
  console.log('detail routes checked:', targets)
  console.log('pageerrors:', errors)
  expect(broken, `broken detail routes:\n${broken.join('\n')}`).toEqual([])
})
