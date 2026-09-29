import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const pin = (pkg) => path.resolve(__dirname, 'node_modules', pkg)

// Separate from vite.config.js on purpose: keeps the test runner's config
// (jsdom env, setup file, globals) out of the production build config, so
// nothing test-only ever accidentally affects `vite build`.
export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    // See vite.config.js — @hatch/api (shared with mobile/'s React 18)
    // otherwise resolves these to the hoisted root copy, not this app's own.
    alias: {
      react: pin('react'),
      'react-dom': pin('react-dom'),
    },
  },
  test: {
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
