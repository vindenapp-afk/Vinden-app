import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// @hatch/api is a workspace package shared with mobile/ (React 18, an
// incompatible major). Its physical location under packages/api/ resolves
// bare `react`/`@tanstack/react-query` imports by walking up from there,
// landing on whatever got hoisted to the workspace root instead of this
// app's own copies — a second React instance, causing "Invalid hook call".
// Explicit aliases (not just `resolve.dedupe`, which vitest's non-browser
// module graph doesn't consistently honor) pin every resolution to this
// app's own node_modules regardless of where the importing file lives.
const pin = (pkg) => path.resolve(__dirname, 'node_modules', pkg)

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    // Only react/react-dom have two copies (frontend's own 19.x vs the
    // workspace-root 18.x hoisted for mobile/) — @tanstack/react-query has
    // just the one root copy since both apps' semver ranges accept it, so
    // aliasing it too would point at a path that doesn't exist here.
    alias: {
      react: pin('react'),
      'react-dom': pin('react-dom'),
    },
  },
  server: {
    port: 5173,
    // Bind to 0.0.0.0 so other devices on the LAN (e.g. your phone) can reach
    // the dev server at http://<your-computer-ip>:5173. The proxy below still
    // runs on this machine, so the phone only needs to reach port 5173.
    host: true,
    // Proxy API + Socket.IO to the NestJS backend so the browser stays
    // same-origin in dev (no CORS preflight, cookies/headers just work).
    // Set VITE_API_URL to an absolute URL to opt out of this.
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
})
