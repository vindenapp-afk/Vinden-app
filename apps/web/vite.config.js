import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// apps/web/ and apps/mobile/ share packages/api-client (@hatch/api), so they must resolve
// to ONE copy of React. Both pin the exact same version (Expo dictates mobile's),
// letting npm hoist a single copy to the workspace root. A second copy — e.g. a
// `^` range drifting ahead of mobile's pin — breaks hooks with "Cannot read
// properties of null (reading 'useRef')". Keep frontend's react/react-dom in
// lockstep with apps/mobile/package.json.

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom'],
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
