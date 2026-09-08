/**
 * Thin wrapper around Google Identity Services (GIS). Loads the GIS script once
 * and exposes a promise-based `requestGoogleIdToken()` that opens Google's
 * one-tap / popup flow and resolves with the ID token (a JWT) to POST to
 * `/auth/google`.
 *
 * No-ops (throws) when `GOOGLE_CLIENT_ID` is empty — callers gate the button on
 * `isGoogleSignInConfigured()`.
 */
import { GOOGLE_CLIENT_ID } from './config.js'

const GIS_SRC = 'https://accounts.google.com/gsi/client'
let scriptPromise = null

export function isGoogleSignInConfigured() {
  return !!GOOGLE_CLIENT_ID
}

function loadGisScript() {
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve()
    const el = document.createElement('script')
    el.src = GIS_SRC
    el.async = true
    el.defer = true
    el.onload = () => resolve()
    el.onerror = () => reject(new Error('Could not load Google Sign-In.'))
    document.head.appendChild(el)
  })
  return scriptPromise
}

/**
 * Resolves with a Google ID token, or rejects if the user dismisses the prompt
 * or Google is unreachable.
 */
export async function requestGoogleIdToken() {
  if (!GOOGLE_CLIENT_ID) throw new Error('Google Sign-In is not configured.')
  await loadGisScript()

  return new Promise((resolve, reject) => {
    let settled = false
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: (response) => {
        settled = true
        if (response?.credential) resolve(response.credential)
        else reject(new Error('Google did not return a credential.'))
      },
      auto_select: false,
      cancel_on_tap_outside: true,
    })
    window.google.accounts.id.prompt((notification) => {
      // If one-tap can't show (dismissed, cooldown, unsupported), fall back to
      // the popup by rendering a hidden button and clicking it.
      if (settled) return
      if (notification.isNotDisplayed?.() || notification.isSkippedMoment?.() || notification.isDismissedMoment?.()) {
        const holder = document.createElement('div')
        holder.style.position = 'fixed'
        holder.style.opacity = '0'
        holder.style.pointerEvents = 'none'
        document.body.appendChild(holder)
        window.google.accounts.id.renderButton(holder, { type: 'standard' })
        const btn = holder.querySelector('div[role="button"]')
        if (btn) btn.click()
        setTimeout(() => {
          if (!settled) {
            reject(new Error('Google Sign-In was dismissed.'))
            holder.remove()
          }
        }, 60_000)
      }
    })
  })
}
