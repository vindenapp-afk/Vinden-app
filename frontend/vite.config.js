import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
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
