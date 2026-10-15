// Runtime configuration, read once from Vite's import.meta.env.
// See .env.example for the full list and meaning of each var.
//
// Read each variable as `import.meta.env.VITE_X`, never through a saved
// `import.meta.env` object: when the whole object is referenced, a production
// build inlines every VITE_* value into the bundle, used or not (that is how
// VITE_DEV_TOKEN reached production bundles).

export const API_URL = import.meta.env.VITE_API_URL || '/api/v1'

// Socket.IO connects to the bare backend host (no /api/v1). When the API is
// proxied (API_URL starts with "/"), same-origin works and '' lets socket.io
// use the page origin + the /socket.io proxy.
export const WS_URL =
  import.meta.env.VITE_WS_URL || (API_URL.startsWith('/') ? '' : API_URL.replace(/\/api\/v1\/?$/, ''))

// Optional bearer token for local development: seeds the session before
// signing in. Development server only (`import.meta.env.DEV`); a production
// build drops the branch and never contains or uses the value.
export const DEV_TOKEN = import.meta.env.DEV ? import.meta.env.VITE_DEV_TOKEN || '' : ''

// Google Sign-In: the OAuth Web client id. Empty → the "Continue with Google"
// button is hidden. Must match the backend's GOOGLE_CLIENT_ID.
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
