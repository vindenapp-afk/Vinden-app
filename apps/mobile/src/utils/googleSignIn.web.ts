import * as WebBrowser from 'expo-web-browser'
import { GOOGLE_CLIENT_ID } from './config'

WebBrowser.maybeCompleteAuthSession()

export function isGoogleSignInConfigured(): boolean {
  return !!GOOGLE_CLIENT_ID
}

// ---- Web: Google Identity Services (GIS) — same script-loaded popup/one-tap
// flow apps/web/src/utils/googleSignIn.js already uses and has proven out.
// `window`/`document` are real DOM here (RN Web renders into an actual
// browser), so this ports near-verbatim instead of needing a separate path.

const GIS_SRC = 'https://accounts.google.com/gsi/client'
let gisScriptPromise: Promise<void> | null = null

function loadGisScript(): Promise<void> {
  if (gisScriptPromise) return gisScriptPromise
  gisScriptPromise = new Promise((resolve, reject) => {
    const w = window as any
    if (w.google?.accounts?.id) return resolve()
    const el = document.createElement('script')
    el.src = GIS_SRC
    el.async = true
    el.defer = true
    el.onload = () => resolve()
    el.onerror = () => reject(new Error('Could not load Google Sign-In.'))
    document.head.appendChild(el)
  })
  return gisScriptPromise
}

function requestGoogleIdTokenWeb(): Promise<string> {
  return new Promise((resolve, reject) => {
    loadGisScript().then(() => {
      const w = window as any
      let settled = false
      w.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response: { credential?: string }) => {
          settled = true
          if (response?.credential) resolve(response.credential)
          else reject(new Error('Google did not return a credential.'))
        },
        auto_select: false,
        cancel_on_tap_outside: true,
      })
      w.google.accounts.id.prompt((notification: any) => {
        if (settled) return
        if (notification.isNotDisplayed?.() || notification.isSkippedMoment?.() || notification.isDismissedMoment?.()) {
          const holder = document.createElement('div')
          holder.style.position = 'fixed'
          holder.style.opacity = '0'
          holder.style.pointerEvents = 'none'
          document.body.appendChild(holder)
          w.google.accounts.id.renderButton(holder, { type: 'standard' })
          const btn = holder.querySelector('div[role="button"]') as HTMLElement | null
          btn?.click()
          setTimeout(() => {
            if (!settled) {
              reject(new Error('Google Sign-In was dismissed.'))
              holder.remove()
            }
          }, 60_000)
        }
      })
    }, reject)
  })
}


export function useGoogleIdToken(): () => Promise<string> {
  return requestGoogleIdTokenWeb
}
