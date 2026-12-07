// Runtime configuration, read once from Expo's public env vars (inlined at
// build time — see https://docs.expo.dev/guides/environment-variables/).
// Mirrors apps/web/src/utils/config.js's two-base-URL split: REST goes
// through `/api/v1`, Socket.IO connects to the bare backend host.

export const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api/v1'

export const WS_URL =
  process.env.EXPO_PUBLIC_WS_URL || API_URL.replace(/\/api\/v1\/?$/, '')

// Optional bearer token for local development before signing in manually.
// Development builds only: EXPO_PUBLIC_* values are inlined into the bundle, so
// without the __DEV__ gate a release built with this set would ship the token
// and start signed in as that user (scripts/mobile/check-release-bundle.mjs).
// `typeof` guard: frontend Vitest suites import this module, and only React
// Native defines __DEV__.
export const DEV_TOKEN =
  typeof __DEV__ !== 'undefined' && __DEV__ ? process.env.EXPO_PUBLIC_DEV_TOKEN || '' : ''

// Google Sign-In OAuth client id (must match the backend's GOOGLE_CLIENT_ID).
// See src/utils/googleSignIn.ts + AuthProvider.signInWithGoogle.
export const GOOGLE_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || ''

const publicHttpsUrl = (value: string | undefined) => {
  try {
    const url = new URL(value || '')
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch { return '' }
}

export const PRIVACY_POLICY_URL = publicHttpsUrl(process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL)
export const TERMS_URL = publicHttpsUrl(process.env.EXPO_PUBLIC_TERMS_URL)
export const ACCOUNT_DELETION_URL = publicHttpsUrl(process.env.EXPO_PUBLIC_ACCOUNT_DELETION_URL)
const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || ''
export const SUPPORT_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail) ? supportEmail : ''
