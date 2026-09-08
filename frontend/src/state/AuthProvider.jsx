import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { API_URL, DEV_TOKEN } from '../utils/config.js'
import { createApiClient } from '../services/client.js'
import { ApiError } from '../services/ApiError.js'

/**
 * Auth for the web SPA. Backed by the backend's local JWT auth
 * (`POST /auth/login` — email/password admin now, Google later). The bearer
 * token is kept in `localStorage`; `getToken()` hands it to the API client.
 *
 * `useAuth()` shape:
 *   { status, user, route, getToken, signIn, finishOnboarding, refresh, signOut,
 *     setToken, clearToken }
 *   status : 'loading' | 'anonymous' | 'authenticated'
 *   user   : the `/auth/me` user payload or null
 *   route  : 'onboarding' | 'home' | null  (backend routing decision)
 */

const TOKEN_KEY = 'hatch:auth-token'
const AuthContext = createContext(null)

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>')
  return ctx
}

function readStoredToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY) || null
  } catch {
    return null
  }
}

export function AuthProvider({ children }) {
  const tokenRef = useRef(readStoredToken() || DEV_TOKEN || null)
  const [status, setStatus] = useState(tokenRef.current ? 'loading' : 'anonymous')
  const [user, setUser] = useState(null)
  const [route, setRoute] = useState(null)

  const getToken = useCallback(async () => tokenRef.current, [])

  const client = useMemo(() => createApiClient({ baseUrl: API_URL, getToken }), [getToken])

  const persist = useCallback((token) => {
    tokenRef.current = token || null
    try {
      if (token) window.localStorage.setItem(TOKEN_KEY, token)
      else window.localStorage.removeItem(TOKEN_KEY)
    } catch {
      /* localStorage unavailable — token still lives in the ref for this tab */
    }
  }, [])

  const refresh = useCallback(async () => {
    if (!tokenRef.current) {
      setUser(null)
      setRoute(null)
      setStatus('anonymous')
      return null
    }
    setStatus('loading')
    try {
      const res = await client.get('/auth/me')
      setUser(res.user ?? null)
      setRoute(res.route ?? null)
      setStatus('authenticated')
      return res
    } catch (err) {
      if (err instanceof ApiError && err.isUnauthorized) {
        persist(null)
        setUser(null)
        setRoute(null)
        setStatus('anonymous')
        return null
      }
      setStatus('anonymous')
      throw err
    }
  }, [client, persist])

  const signIn = useCallback(
    async ({ email, password }) => {
      const res = await client.post('/auth/login', { email, password })
      persist(res.token)
      setUser(res.user ?? null)
      setRoute(res.route ?? null)
      setStatus('authenticated')
      return res
    },
    [client, persist],
  )

  /**
   * Minimal onboarding completion for a brand-new user: set the profile base
   * (also assigns the username the profile routes need), mark onboarding
   * complete, then re-read the routing decision.
   */
  const finishOnboarding = useCallback(
    async ({ firstName, lastName } = {}) => {
      if (firstName) {
        await client.put('/onboarding/profile-base', {
          firstName,
          ...(lastName ? { lastName } : {}),
        })
      }
      await client.post('/onboarding/complete')
      return refresh()
    },
    [client, refresh],
  )

  const setToken = useCallback(
    (token) => {
      persist(token)
      return refresh()
    },
    [persist, refresh],
  )

  const clearToken = useCallback(() => {
    persist(null)
    setUser(null)
    setRoute(null)
    setStatus('anonymous')
  }, [persist])

  // Validate a persisted / env token on first mount.
  useEffect(() => {
    if (tokenRef.current) void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const value = useMemo(
    () => ({
      status,
      user,
      route,
      getToken,
      signIn,
      finishOnboarding,
      refresh,
      setToken,
      clearToken,
      signOut: clearToken,
    }),
    [status, user, route, getToken, signIn, finishOnboarding, refresh, setToken, clearToken],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
