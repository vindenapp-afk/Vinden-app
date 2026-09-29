/**
 * Connections — the social graph. Ported from frontend/src/services/connections.js.
 * `client` is the object from `useApi()`.
 */
import type { ApiClient } from './client'

export function connectionName(u: any) {
  if (!u) return 'Someone'
  const full = [u.firstName, u.lastName].filter(Boolean).join(' ').trim()
  return full || u.username || 'Someone'
}

export const connect = (client: ApiClient, targetUserId: string) => client.post('/connections', { targetUserId })

export const listConnections = (client: ApiClient, { state, cursor }: { state?: string; cursor?: string } = {}) => {
  const q = new URLSearchParams()
  if (state) q.set('state', state)
  if (cursor) q.set('cursor', cursor)
  const qs = q.toString()
  return client.get(`/connections${qs ? `?${qs}` : ''}`)
}

export const respondToConnection = (client: ApiClient, id: string, action: 'accept' | 'decline' | 'withdraw') =>
  client.patch(`/connections/${id}`, { action })

export const removeConnection = (client: ApiClient, id: string) => client.del(`/connections/${id}`)

export const blockUser = (client: ApiClient, userId: string) => client.post(`/users/${userId}/block`, {})
export const unblockUser = (client: ApiClient, userId: string) => client.del(`/users/${userId}/block`)
