import { useSuspenseQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import {
  getNotifications,
  updateNotifications,
  getInterests,
  updateInterests,
  updateJourney,
  getAccount,
  updateAccount,
  getPrivacy,
  updatePrivacy,
  listBlocked,
  exportAccountData,
  requestAccountDeletion,
  cancelAccountDeletion,
} from './settings.js'

export const settingsKeys = {
  notifications: ['settings', 'notifications'],
  interests: ['settings', 'interests'],
  account: ['settings', 'account'],
  privacy: ['settings', 'privacy'],
  blocked: ['settings', 'blocked'],
}

function useSection(key, fetcher, writer) {
  const client = useApi()
  const qc = useQueryClient()
  const query = useSuspenseQuery({ queryKey: key, queryFn: () => fetcher(client) })
  const mutation = useMutation({
    mutationFn: (body) => writer(client, body),
    // Optimistically merge; the writer echoes the new state so onSettled re-reads.
    onMutate: async (body) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData(key)
      qc.setQueryData(key, (old) => ({ ...(old ?? {}), ...body }))
      return { prev }
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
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

export function useInterestsSettings() {
  const client = useApi()
  const qc = useQueryClient()
  const query = useSuspenseQuery({ queryKey: settingsKeys.interests, queryFn: () => getInterests(client) })
  const inv = () => qc.invalidateQueries({ queryKey: settingsKeys.interests })
  return {
    data: query.data,
    setTopics: useMutation({ mutationFn: (topics) => updateInterests(client, topics), onSuccess: inv }),
    setJourney: useMutation({ mutationFn: (jp) => updateJourney(client, jp), onSuccess: inv }),
  }
}

export function useBlockedUsers() {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: settingsKeys.blocked,
    queryFn: () => listBlocked(client),
    select: (res) => res.items ?? [],
  })
}

export function useAccountLifecycle() {
  const client = useApi()
  return {
    exportData: useMutation({ mutationFn: () => exportAccountData(client) }),
    requestDeletion: useMutation({ mutationFn: () => requestAccountDeletion(client) }),
    cancelDeletion: useMutation({ mutationFn: () => cancelAccountDeletion(client) }),
  }
}
