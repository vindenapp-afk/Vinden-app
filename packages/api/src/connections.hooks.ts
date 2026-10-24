import { useSuspenseInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import { feedKeys } from './feed.hooks'
import { connect, listConnections, respondToConnection, removeConnection, blockUser, unblockUser } from './connections'

// Ported from frontend/src/services/connections.hooks.js.
export const connectionKeys = {
  all: ['connections'],
  list: (state?: string) => ['connections', state ?? 'all'],
}

export function useConnections(state?: string) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: connectionKeys.list(state),
    queryFn: ({ pageParam }: { pageParam?: string }) => listConnections(client, { state, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({ connections: data.pages.flatMap((p: any) => p.connections ?? []) }),
  })
}

export function useConnectionActions(profileUsername?: string) {
  const client = useApi()
  const qc = useQueryClient()
  const onSuccess = () => {
    qc.invalidateQueries({ queryKey: connectionKeys.all })
    qc.invalidateQueries({ queryKey: feedKeys.all })
    if (profileUsername) qc.invalidateQueries({ queryKey: ['profile', profileUsername] })
  }

  return {
    connect: useMutation({ mutationFn: (targetUserId: string) => connect(client, targetUserId), onSuccess }),
    respond: useMutation({
      mutationFn: ({ id, action }: { id: string; action: 'accept' | 'decline' | 'withdraw' }) =>
        respondToConnection(client, id, action),
      // Settled, not success: a 409 (answered on another device, or withdrawn)
      // must still refresh the list so the stale row disappears.
      onSettled: onSuccess,
    }),
    remove: useMutation({ mutationFn: (id: string) => removeConnection(client, id), onSuccess }),
    block: useMutation({ mutationFn: (userId: string) => blockUser(client, userId), onSuccess }),
    unblock: useMutation({ mutationFn: (userId: string) => unblockUser(client, userId), onSuccess }),
  }
}
