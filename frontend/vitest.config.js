import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Separate from vite.config.js on purpose: keeps the test runner's config
// (jsdom env, setup file, globals) out of the production build config, so
// nothing test-only ever accidentally affects `vite build`.
export default defineConfig({
  plugins: [react()],
  resolve: {
    // frontend/ and mobile/ pin the same React version, so there is exactly one
    // hoisted copy. Keep these versions in lockstep (see vite.config.js).
    dedupe: ['react', 'react-dom'],
  },
  test: {
    // Bound memory/process pressure when Docker and the backend audit run alongside tests.
    maxWorkers: 2,
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    css: false,
    // Unit tests live in src/; e2e/ is Playwright (its own runner + glob).
    include: ['src/**/*.{test,spec}.{js,jsx}'],
    exclude: ['node_modules', 'dist', 'e2e/**'],
    // Vitest externalizes node_modules deps by default (loaded via Node's
    // own require, bypassing Vite's resolver/aliases entirely) — that's how
    // @tanstack/react-query kept reaching the workspace-root React copy
    // despite the alias above. Forcing it through Vite's transform makes the
    // alias actually apply.
    server: {
      deps: {
        inline: ['@tanstack/react-query'],
      },
    },
  },
})
