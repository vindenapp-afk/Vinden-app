import { useSuspenseInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import {
  connect,
  listConnections,
  respondToConnection,
  removeConnection,
  blockUser,
  unblockUser,
} from './connections.js'

export const connectionKeys = {
  all: ['connections'],
  list: (state) => ['connections', state ?? 'all'],
}

/** Connections list by state ('pending' | 'accepted' | 'blocked'). Suspense, infinite. */
export function useConnections(state) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: connectionKeys.list(state),
    queryFn: ({ pageParam }) => listConnections(client, { state, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({
      connections: data.pages.flatMap((p) => p.connections ?? []),
    }),
  })
}

/**
 * Graph actions. Every mutation invalidates all connection lists and (when a
 * username is given) that profile so its `connectionState` refreshes.
 */
export function useConnectionActions(profileUsername) {
  const client = useApi()
  const qc = useQueryClient()
  const onSuccess = () => {
    qc.invalidateQueries({ queryKey: connectionKeys.all })
    if (profileUsername) qc.invalidateQueries({ queryKey: ['profile', profileUsername] })
  }

  return {
    connect: useMutation({ mutationFn: (targetUserId) => connect(client, targetUserId), onSuccess }),
    respond: useMutation({
      mutationFn: ({ id, action }) => respondToConnection(client, id, action),
      onSuccess,
    }),
    remove: useMutation({ mutationFn: (id) => removeConnection(client, id), onSuccess }),
    block: useMutation({ mutationFn: (userId) => blockUser(client, userId), onSuccess }),
    unblock: useMutation({ mutationFn: (userId) => unblockUser(client, userId), onSuccess }),
  }
}
