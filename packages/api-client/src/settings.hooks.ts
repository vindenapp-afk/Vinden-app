import { useQuery, useSuspenseQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import {
  getNotifications,
  updateNotifications,
  getAccount,
  updateAccount,
  getPrivacy,
  updatePrivacy,
  listBlocked,
  blockUser,
  unblockUser,
  exportAccountData,
  getAccountExport,
  requestAccountDeletion,
  cancelAccountDeletion,
  getInterests,
  updateInterests,
  updateJourney,
} from './settings'

// Ported from apps/web/src/services/settings.hooks.js.
export const settingsKeys = {
  notifications: ['settings', 'notifications'],
  account: ['settings', 'account'],
  privacy: ['settings', 'privacy'],
  blocked: ['settings', 'blocked'],
  interests: ['settings', 'interests'],
}

/** Journey point + interest topics (onboarding-adjacent settings). Suspense. */
export function useInterestsSettings() {
  const client = useApi()
  const qc = useQueryClient()
  const query = useSuspenseQuery({ queryKey: settingsKeys.interests, queryFn: () => getInterests(client) })
  const inv = () => qc.invalidateQueries({ queryKey: settingsKeys.interests })
  return {
    data: query.data,
    setTopics: useMutation({ mutationFn: (topics: string[]) => updateInterests(client, topics), onSuccess: inv }),
    setJourney: useMutation({ mutationFn: (jp: string) => updateJourney(client, jp), onSuccess: inv }),
  }
}

function useSection(key: string[], fetcher: (c: any) => Promise<any>, writer: (c: any, body: any) => Promise<any>) {
  const client = useApi()
  const qc = useQueryClient()
  const query = useSuspenseQuery({ queryKey: key, queryFn: () => fetcher(client) })
  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => writer(client, body),
    onMutate: async (body: Record<string, unknown>) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData(key)
      qc.setQueryData(key, (old: any) => ({ ...(old ?? {}), ...body }))
      return { prev }
    },
    onError: (_e: unknown, _v: Record<string, unknown>, ctx: any) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
  return { data: query.data, update: mutation }
}

export function useNotificationSettings() {
  return useSection(settingsKeys.notifications, getNotifications, updateNotifications)
}
export function useAccountSettings() {
  return useSection(settingsKeys.account, getAccount, updateAccount)
}
export function usePrivacySettings() {
  return useSection(settingsKeys.privacy, getPrivacy, updatePrivacy)
}

export function useBlockedUsers() {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: settingsKeys.blocked,
    queryFn: () => listBlocked(client),
    select: (res: any) => res.items ?? [],
  })
}

/**
 * Block / unblock a user (POST|DELETE /users/:id/block). Refreshes the blocked
 * list, the affected profile and every card list, since blocked authors drop out.
 */
export function useBlockActions(profileUsername?: string) {
  const client = useApi()
  const qc = useQueryClient()
  const onSuccess = () => {
    qc.invalidateQueries({ queryKey: settingsKeys.blocked })
    qc.invalidateQueries({ queryKey: ['feed'] })
    qc.invalidateQueries({ queryKey: ['works'] })
    if (profileUsername) qc.invalidateQueries({ queryKey: ['profile', profileUsername] })
  }
  return {
    block: useMutation({ mutationFn: (userId: string) => blockUser(client, userId), onSuccess }),
    unblock: useMutation({ mutationFn: (userId: string) => unblockUser(client, userId), onSuccess }),
  }
}

/**
 * Export status. Polls every 10s while an export is being built; a ready
 * export's link is short-lived, so it is refetched on focus, not cached.
 */
export function useAccountExport() {
  const client = useApi()
  return useQuery({
    queryKey: ['settings', 'account-export'],
    queryFn: () => getAccountExport(client) as Promise<any>,
    staleTime: 0,
    refetchInterval: (q: any) => (q.state.data?.status === 'pending' ? 10_000 : false),
  })
}

export function useAccountLifecycle() {
  const client = useApi()
  const qc = useQueryClient()
  return {
    exportData: useMutation({
      mutationFn: () => exportAccountData(client),
      onSuccess: () => qc.invalidateQueries({ queryKey: ['settings', 'account-export'] }),
    }),
    requestDeletion: useMutation({ mutationFn: () => requestAccountDeletion(client) }),
    cancelDeletion: useMutation({ mutationFn: () => cancelAccountDeletion(client) }),
  }
}
