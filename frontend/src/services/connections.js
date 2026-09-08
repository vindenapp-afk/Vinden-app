/**
 * Connections — the social graph. Ported from the Expo app's `lib/connections.ts`.
 *   POST   /connections            { targetUserId }   → pending edge
 *   GET    /connections?state=…&cursor=…              → { connections, nextCursor }
 *   PATCH  /connections/:id         { action }         → accept | decline | withdraw
 *   DELETE /connections/:id                            → remove an accepted connection
 *   POST/DELETE /users/:id/block
 *
 * `client` is the object from `useApi()`.
 */

export function connectionName(u) {
  if (!u) return 'Someone'
  const full = [u.firstName, u.lastName].filter(Boolean).join(' ').trim()
  return full || u.username || 'Someone'
}

export const connect = (client, targetUserId) => client.post('/connections', { targetUserId })

export const listConnections = (client, { state, cursor } = {}) => {
  const q = new URLSearchParams()
  if (state) q.set('state', state)
  if (cursor) q.set('cursor', cursor)
  const qs = q.toString()
  return client.get(`/connections${qs ? `?${qs}` : ''}`)
}

export const respondToConnection = (client, id, action) =>
  client.patch(`/connections/${id}`, { action }) // action ∈ 'accept' | 'decline' | 'withdraw'

export const removeConnection = (client, id) => client.del(`/connections/${id}`)

export const blockUser = (client, userId) => client.post(`/users/${userId}/block`, {})
export const unblockUser = (client, userId) => client.del(`/users/${userId}/block`)
