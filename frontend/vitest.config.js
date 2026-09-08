import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Separate from vite.config.js on purpose: keeps the test runner's config
// (jsdom env, setup file, globals) out of the production build config, so
// nothing test-only ever accidentally affects `vite build`.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    css: false,
    // Unit tests live in src/; e2e/ is Playwright (its own runner + glob).
    include: ['src/**/*.{test,spec}.{js,jsx}'],
    exclude: ['node_modules', 'dist', 'e2e/**'],
  },
})
