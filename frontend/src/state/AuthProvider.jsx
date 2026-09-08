import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { API_URL, DEV_TOKEN } from '../utils/config.js'
import { createApiClient } from '../services/client.js'
import { ApiError } from '../services/ApiError.js'
import { uploadMedia } from '../services/media.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const httpsUrl = (v) => {
  const s = String(v ?? '').trim()
  if (!s) return undefined
  return /^https?:\/\//i.test(s) ? s : `https://${s}`
}
const clean = (obj) => {
  const out = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && v !== '') out[k] = v
  }
  return out
}

/**
 * Map an OnboardingFlow role + its detail fields to the backend's
 * `roleSchema` discriminated union. Returns null when the required fields for
 * that role aren't all present (the call is skipped rather than 422'd).
 */
function buildRolePayload(role, rd = {}) {
  if (!role) return null
  if (role === 'student') {
    const eduLevel = rd.level
    if (!eduLevel) return null
    const body = clean({ role: 'student', eduLevel, field: rd.fieldOfStudy, year: rd.year, degree: rd.degree, collegeEmail: rd.collegeEmail })
    if (['Graduate', 'Undergraduate'].includes(eduLevel) && !(body.field && body.year && body.degree)) return null
    return body
  }
  if (role === 'founder') {
    if (!rd.startupName || !rd.industry || !rd.stage || !rd.teamSize || !rd.fundingStage) return null
    return clean({ role: 'founder', startupName: rd.startupName, industry: rd.industry, stage: rd.stage, teamSize: rd.teamSize, fundingStage: rd.fundingStage, website: httpsUrl(rd.website) })
  }
  if (role === 'professional') {
    if (!rd.jobTitle || !rd.industry || !rd.experience || !rd.type) return null
    return clean({ role: 'professional', jobTitle: rd.jobTitle, industry: rd.industry, experienceLevel: rd.experience, employmentType: rd.type, careerGoals: Array.isArray(rd.careerGoals) ? rd.careerGoals.slice(0, 5) : [] })
  }
  if (role === 'freelancer') {
    if (!rd.primarySkill || !rd.category || !rd.freelanceType) return null
    const min = Number(String(rd.rateMin ?? '').replace(/[^\d.]/g, ''))
    const max = Number(String(rd.rateMax ?? '').replace(/[^\d.]/g, ''))
    return clean({
      role: 'freelancer', primarySkill: rd.primarySkill, category: rd.category, freelanceType: rd.freelanceType,
      minRate: Number.isFinite(min) && min > 0 ? min : undefined,
      maxRate: Number.isFinite(max) && max > 0 ? max : undefined,
      portfolioUrl: httpsUrl(rd.portfolio),
    })
  }
  return null
}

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

  const applySession = useCallback((res) => {
    persist(res.token)
    setUser(res.user ?? null)
    setRoute(res.route ?? null)
    setStatus('authenticated')
    return res
  }, [persist])

  const signIn = useCallback(
    async ({ email, password }) => applySession(await client.post('/auth/login', { email, password })),
    [client, applySession],
  )

  /** Exchange a Google ID token (from Google Identity Services) for a session. */
  const signInWithGoogle = useCallback(
    async (idToken) => applySession(await client.post('/auth/google', { idToken })),
    [client, applySession],
  )

  /**
   * Onboarding completion for a brand-new user. `profile-base` + `complete` are
   * the critical path (they assign the username the profile routes need and
   * flip `isOnboardingComplete`); role / interests / communities are enrichment
   * and are sent best-effort — a 422 on one of them must not block finishing.
   */
  const finishOnboarding = useCallback(
    async (data = {}) => {
      const { firstName, lastName, avatarFile, roles = [], roleDetails = {}, interests = [], communities = [] } = data

      let avatarMediaId
      if (avatarFile) {
        try {
          avatarMediaId = (await uploadMedia(client, avatarFile, 'avatar')).mediaId
        } catch {
          /* non-fatal — finish without an avatar */
        }
      }

      if (firstName) {
        await client.put('/onboarding/profile-base', {
          firstName,
          ...(lastName ? { lastName } : {}),
          ...(avatarMediaId ? { avatarMediaId } : {}),
        })
      }

      const rolePayload = buildRolePayload(roles[0], roleDetails[roles[0]])
      if (rolePayload) {
        try { await client.post('/onboarding/role', rolePayload) } catch { /* best-effort */ }
      }

      try {
        await client.post(
          '/onboarding/interests',
          interests.length >= 3 ? { topics: interests } : { skipped: true },
        )
      } catch { /* best-effort */ }

      const communityIds = communities.filter((id) => UUID_RE.test(String(id)))
      if (communityIds.length) {
        try { await client.post('/onboarding/communities', { communityIds }) } catch { /* best-effort */ }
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
      signInWithGoogle,
      finishOnboarding,
      refresh,
      setToken,
      clearToken,
      signOut: clearToken,
    }),
    [status, user, route, getToken, signIn, signInWithGoogle, finishOnboarding, refresh, setToken, clearToken],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
