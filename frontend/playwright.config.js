import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests. They run against a real backend, so before `npm run e2e`:
 *
 *   docker compose -f ../infra/docker/docker-compose.yml up -d \
 *     postgres redis-cache redis-queue minio createbuckets mailhog
 *   cd ../backend && npx prisma migrate deploy && npx prisma db seed && npm run dev
 *
 * Playwright starts the Vite dev server itself (see `webServer`).
 *
 * Override the login used by the specs with E2E_EMAIL / E2E_PASSWORD; they
 * default to the seeded admin from backend/.env.example.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
