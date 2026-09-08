import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { API_URL, DEV_TOKEN } from '../utils/config.js'
import { createApiClient } from '../services/client.js'
import { ApiError } from '../services/ApiError.js'

/**
 * Auth SEAM — intentionally minimal for now.
 *
 * Real authentication is deferred; the priority is wiring the frontend to the
 * backend API. Every consumer uses the same `useAuth()` shape so swapping in a
 * real implementation later touches only this file:
 *
 *   { status, user, route, getToken, setToken, clearToken, refresh, signOut }
 *
 * The bearer token comes from (in order): a runtime token set via `setToken`
 * (persisted to localStorage), or `VITE_DEV_TOKEN` from .env. With no token,
 * `getToken()` returns null and authenticated endpoints will 401 — expected
 * until auth is integrated.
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
        setUser(null)
        setRoute(null)
        setStatus('anonymous')
        return null
      }
      setStatus('anonymous')
      throw err
    }
  }, [client])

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
      setToken,
      clearToken,
      refresh,
      signOut: clearToken,
    }),
    [status, user, route, getToken, setToken, clearToken, refresh],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
