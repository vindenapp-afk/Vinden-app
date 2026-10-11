import { test, expect } from '@playwright/test'

const EMAIL = process.env.E2E_EMAIL || 'admin@hatch.local'
const PASSWORD = process.env.E2E_PASSWORD || 'devpass123'

async function login(page) {
  await page.goto('/')
  if (await page.evaluate(() => !!localStorage.getItem('hatch:auth-token')).catch(() => false)) {
    await page.goto('/home')
    await expect(page.getByRole('button', { name: /Add New/ })).toBeVisible({ timeout: 15_000 })
    return
  }
  await page.getByLabel('Email', { exact: true }).fill(EMAIL)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  // Lands on the home feed once /auth/me resolves route: 'home'.
  await expect(page.getByRole('button', { name: /Add New/ })).toBeVisible({ timeout: 15_000 })
}

// One real session for this sequential suite keeps the auth anti-abuse limit
// intact. Each test gets a fresh browser context; sign-out runs last.
let storageState
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage({ baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173' })
  try {
    await login(page)
    storageState = await page.context().storageState()
  } finally { await page.close() }
})
test.beforeEach(async ({ context }) => {
  await context.addInitScript((origins) => {
    const entry = origins.find((item) => item.origin === location.origin)
    for (const { name, value } of entry?.localStorage ?? []) localStorage.setItem(name, value)
  }, storageState.origins)
})

test('logs in and reaches the home feed', async ({ page }) => {
  await login(page)
  await expect(page).toHaveURL(/\/home$/)
})

test('composes a text post and it appears in the feed', async ({ page }) => {
  await login(page)

  const body = `e2e post ${Date.now()}`
  await page.getByRole('button', { name: /Add New/ }).click()
  await page.getByText('New Post', { exact: true }).click()

  await page.getByLabel('Post text').fill(body)
  await page.getByRole('button', { name: 'Post' }).click()

  await expect(page).toHaveURL(/\/home$/, { timeout: 15_000 })
  await expect(page.getByText(body)).toBeVisible({ timeout: 15_000 })
})

test('opens Notifications and Messages from the home header', async ({ page }) => {
  await login(page)

  await page.getByRole('button', { name: 'Notifications' }).click()
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible()
  await page.goBack()

  await page.getByRole('button', { name: 'Messages' }).click()
  await expect(page.getByRole('heading', { name: 'Messages' })).toBeVisible()
})

test('signs out, revokes the session, and returns to reference authentication', async ({ page }) => {
  await login(page)
  const token = await page.evaluate(() => localStorage.getItem('hatch:auth-token'))
  await page.goto('/settings')
  const logout = page.waitForResponse((response) => response.url().endsWith('/auth/logout') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  expect((await logout).ok()).toBe(true)
  await expect(page.getByRole('heading', { name: 'Login or Signup' })).toBeVisible()
  const oldSession = await page.request.get('/api/v1/auth/me', { headers: { Authorization: `Bearer ${token}` } })
  expect(oldSession.status()).toBe(401)
})
