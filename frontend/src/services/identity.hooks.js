import { useSuspenseQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import { getSessions, revokeSession } from './identity.js'

export const sessionKeys = { all: ['auth', 'sessions'] }

/** Active sessions (suspense). Local (non-Clerk) auth returns an empty list. */
export function useSessions() {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: sessionKeys.all,
    queryFn: () => getSessions(client),
    select: (res) => res.sessions ?? [],
  })
}

export function useRevokeSession() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (sessionId) => revokeSession(client, sessionId),
    onSuccess: () => qc.invalidateQueries({ queryKey: sessionKeys.all }),
  })
}
