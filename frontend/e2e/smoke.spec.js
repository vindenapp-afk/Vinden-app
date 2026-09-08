import { test, expect } from '@playwright/test'

const EMAIL = process.env.E2E_EMAIL || 'admin@hatch.local'
const PASSWORD = process.env.E2E_PASSWORD || 'devpass123'

async function login(page) {
  await page.goto('/')
  await page.getByLabel('Email', { exact: true }).fill(EMAIL)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in' }).click()
  // Lands on the home feed once /auth/me resolves route: 'home'.
  await expect(page.getByRole('button', { name: /Add New/ })).toBeVisible({ timeout: 15_000 })
}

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
