import { useMemo } from 'react'
import { Platform } from 'react-native'
import * as AuthSession from 'expo-auth-session'
import * as WebBrowser from 'expo-web-browser'
import * as Crypto from 'expo-crypto'
import { GOOGLE_CLIENT_ID } from './config'

WebBrowser.maybeCompleteAuthSession()

export function isGoogleSignInConfigured(): boolean {
  return !!GOOGLE_CLIENT_ID
}

// ---- Web: Google Identity Services (GIS) — same script-loaded popup/one-tap
// flow frontend/src/utils/googleSignIn.js already uses and has proven out.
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

// ---- Native (iOS/Android): expo-auth-session against Google's own OIDC
// discovery document, requesting the id_token response type directly —
// untestable in this environment (no device/simulator), written to the
// current expo-auth-session API since the old `providers/google` helper
// was removed. A `useAuthRequest`-shaped hook, not an imperative call like
// the web path, because AuthSession's request must be built once per render.

const discovery = { authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth' }

function useNativeGoogleAuthRequest() {
  const nonce = useMemo(() => Crypto.randomUUID(), [])
  return AuthSession.useAuthRequest(
    {
      clientId: GOOGLE_CLIENT_ID,
      scopes: ['openid', 'email', 'profile'],
      responseType: AuthSession.ResponseType.IdToken,
      redirectUri: AuthSession.makeRedirectUri(),
      extraParams: { nonce },
    },
    discovery,
  )
}

/**
 * Resolves with a Google ID token to POST to /auth/google, or rejects if the
 * user cancels or Google is unreachable. Web resolves immediately (GIS is
 * imperative); native calls the auth-session hook's promptAsync.
 */
export function useGoogleIdToken(): () => Promise<string> {
  // Always called (never conditionally) to satisfy the Rules of Hooks —
  // Platform.OS is constant for the app's lifetime, but the hook itself
  // must still run unconditionally every render. Its result is simply
  // unused on web, where requestGoogleIdTokenWeb is imperative instead.
  const [, , promptAsync] = useNativeGoogleAuthRequest()

  if (Platform.OS === 'web') {
    return requestGoogleIdTokenWeb
  }

  return async () => {
    if (!GOOGLE_CLIENT_ID) throw new Error('Google Sign-In is not configured.')
    const result = await promptAsync()
    if (result.type !== 'success') throw new Error('Google Sign-In was dismissed.')
    const idToken = (result.params as { id_token?: string } | undefined)?.id_token
    if (!idToken) throw new Error('Google did not return a credential.')
    return idToken
  }
}
