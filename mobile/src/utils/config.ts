// Runtime configuration, read once from Expo's public env vars (inlined at
// build time — see https://docs.expo.dev/guides/environment-variables/).
// Mirrors frontend/src/utils/config.js's two-base-URL split: REST goes
// through `/api/v1`, Socket.IO connects to the bare backend host.

export const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api/v1'

export const WS_URL =
  process.env.EXPO_PUBLIC_WS_URL || API_URL.replace(/\/api\/v1\/?$/, '')

// Optional bearer token for local development before signing in manually.
export const DEV_TOKEN = process.env.EXPO_PUBLIC_DEV_TOKEN || ''

// Google Sign-In OAuth Web client id (must match the backend's GOOGLE_CLIENT_ID).
// Not wired yet in the mobile app — see AuthProvider.signInWithGoogle.
export const GOOGLE_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || ''
