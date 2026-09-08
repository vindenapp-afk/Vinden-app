/**
 * Identity — login + routing decision. See backend src/modules/identity.
 *   POST /auth/login {email,password} → { token, route, user }
 *   GET  /auth/me                     → { route, user, onboardingStep? }
 *
 * `client` is the object from `useApi()`.
 */

export const login = (client, { email, password }) =>
  client.post('/auth/login', { email, password })

export const fetchMe = (client) => client.get('/auth/me')

/** Security → Active Sessions. GET → { sessions: [{ id, status, lastActiveAt, expireAt }] } */
export const getSessions = (client) => client.get('/auth/sessions')
export const revokeSession = (client, sessionId) => client.del(`/auth/sessions/${sessionId}`)
