/**
 * Identity — login + routing decision. See backend src/modules/identity.
 *   POST /auth/login {email,password} → { token, route, user }
 *   GET  /auth/me                     → { route, user, onboardingStep? }
 *
 * `client` is the object from `useApi()`. Not used by either app's
 * AuthProvider directly (each calls `/auth/login` and `/auth/me` inline so
 * the auth bootstrap has no dependency on this package) — this is for the
 * Active Sessions settings screen.
 */
import type { ApiClient } from './client'

export const login = (client: ApiClient, { email, password }: { email: string; password: string }) =>
  client.post('/auth/login', { email, password })

export const fetchMe = (client: ApiClient) => client.get('/auth/me')

/** Security → Active Sessions. GET → { sessions: [{ id, status, createdAt, lastActiveAt, expireAt }] } */
export const getSessions = (client: ApiClient) => client.get('/auth/sessions')
export const revokeSession = (client: ApiClient, sessionId: string) => client.del(`/auth/sessions/${sessionId}`)

/** Send logout with the captured token, independent of the client session scope. */
export async function revokeCurrentSession(baseUrl: string, token: string): Promise<boolean> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
    return response.ok
  } finally {
    clearTimeout(timer)
  }
}
