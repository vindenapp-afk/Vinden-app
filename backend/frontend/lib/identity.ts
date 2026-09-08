/**
 * Identity — session management. See src/modules/identity.
 *   GET    /auth/sessions            → { sessions } (Clerk-backed)
 *   DELETE /auth/sessions/:sessionId → revoke one device
 *
 * `/auth/me` (the routing decision) is read through `useProfile().me()`; this
 * module is only the security surface.
 */
import { useCallback } from 'react';
import { useApiClient } from './api';

export type ApiSession = {
  id: string;
  status: string; // 'active' | 'ended' | 'revoked' | …
  lastActiveAt: string | number | null;
  expireAt: string | number | null;
};

export function useIdentity() {
  const { get, delete: del } = useApiClient();

  const listSessions = useCallback((): Promise<{ sessions: ApiSession[] }> => get('/auth/sessions'), [get]);
  const revokeSession = useCallback(
    (sessionId: string): Promise<unknown> => del(`/auth/sessions/${sessionId}`),
    [del],
  );

  return { listSessions, revokeSession };
}
