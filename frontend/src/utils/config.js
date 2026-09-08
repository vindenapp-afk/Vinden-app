// Runtime configuration, read once from Vite's import.meta.env.
// See .env.example for the full list and meaning of each var.

const env = import.meta.env

export const API_URL = env.VITE_API_URL || '/api/v1'

// Socket.IO connects to the bare backend host (no /api/v1). When the API is
// proxied (API_URL starts with "/"), same-origin works and '' lets socket.io
// use the page origin + the /socket.io proxy.
export const WS_URL =
  env.VITE_WS_URL || (API_URL.startsWith('/') ? '' : API_URL.replace(/\/api\/v1\/?$/, ''))

// Optional bearer token for local development BEFORE real auth is wired.
// Paste a valid backend token here (copied from the already-integrated Expo
// app / browser devtools / Postman) to exercise authenticated endpoints.
// Leave empty and authenticated requests will 401 until auth is integrated.
export const DEV_TOKEN = env.VITE_DEV_TOKEN || ''

// Google Sign-In: the OAuth Web client id. Empty → the "Continue with Google"
// button is hidden. Must match the backend's GOOGLE_CLIENT_ID.
export const GOOGLE_CLIENT_ID = env.VITE_GOOGLE_CLIENT_ID || ''
