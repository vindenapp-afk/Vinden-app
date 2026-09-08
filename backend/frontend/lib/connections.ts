/**
 * Connections — the social graph (request / accept / decline / withdraw / block).
 * Wired to src/modules/connections.
 *   POST   /connections            {targetUserId}      → pending edge
 *   GET    /connections?state=…                        → { connections, nextCursor }
 *   PATCH  /connections/:id        {action}            → accept | decline | withdraw
 *   DELETE /connections/:id                            → remove an accepted connection
 *   POST   /users/:id/block · DELETE /users/:id/block
 *
 * A connection is a request the other user accepts, so `connect` creates a
 * pending edge — the UI shows it as "pending" until accepted. List rows carry the
 * hydrated counterpart (`user`) and a `direction`, so incoming requests can be
 * accepted and outgoing ones withdrawn without a second lookup.
 */
import { useCallback } from 'react';
import { useApiClient } from './api';

export type ConnectionState = 'pending' | 'accepted' | 'blocked';
export type ConnectionAction = 'accept' | 'decline' | 'withdraw';

export type ConnectionUser = {
  id: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  headline: string | null;
  isVerified: boolean;
};

export type ApiConnection = {
  id: string;
  state: ConnectionState;
  requestedBy: string;
  /** 'incoming' = they asked you (accept/decline); 'outgoing' = you asked (withdraw). */
  direction: 'incoming' | 'outgoing';
  createdAt: string;
  updatedAt: string;
  user: ConnectionUser | null;
};

export function connectionName(u: ConnectionUser | null): string {
  if (!u) return 'Someone';
  const full = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
  return full || u.username || 'Someone';
}

export function useConnections() {
  const { get, post, patch, delete: del } = useApiClient();

  const connect = useCallback(
    (targetUserId: string): Promise<{ id: string; state: ConnectionState }> =>
      post('/connections', { targetUserId }),
    [post],
  );

  const list = useCallback(
    (state?: ConnectionState, cursor?: string): Promise<{ connections: ApiConnection[]; nextCursor?: string }> => {
      const q = new URLSearchParams();
      if (state) q.set('state', state);
      if (cursor) q.set('cursor', cursor);
      const qs = q.toString();
      return get(`/connections${qs ? `?${qs}` : ''}`);
    },
    [get],
  );

  const respond = useCallback(
    (id: string, action: ConnectionAction): Promise<unknown> => patch(`/connections/${id}`, { action }),
    [patch],
  );

  const accept = useCallback((id: string) => respond(id, 'accept'), [respond]);
  const decline = useCallback((id: string) => respond(id, 'decline'), [respond]);
  const withdraw = useCallback((id: string) => respond(id, 'withdraw'), [respond]);

  /** Remove an accepted connection (unfriend). */
  const remove = useCallback((id: string): Promise<unknown> => del(`/connections/${id}`), [del]);

  const block = useCallback((userId: string): Promise<unknown> => post(`/users/${userId}/block`, {}), [post]);
  const unblock = useCallback((userId: string): Promise<unknown> => del(`/users/${userId}/block`), [del]);

  return { connect, list, respond, accept, decline, withdraw, remove, block, unblock };
}
