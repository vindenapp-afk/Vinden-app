import {
  useSuspenseInfiniteQuery,
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import { useSocketEvent } from '../realtime/SocketProvider.jsx'
import {
  listNotifications,
  getNotificationCounts,
  markNotificationsRead,
  mapNotification,
} from './notifications.js'

export const notificationKeys = {
  all: ['notifications'],
  list: (category, datePreset) => ['notifications', 'list', category ?? 'all', datePreset ?? 'all'],
  counts: () => ['notifications', 'counts'],
}

/** Notification list, filtered by category + date preset. Suspense, infinite. */
export function useNotificationList({ category, datePreset } = {}) {
  const client = useApi()
  const qc = useQueryClient()
  useSocketEvent('NOTIFICATION_BADGE', () => {
    qc.invalidateQueries({ queryKey: notificationKeys.all })
  })
  return useSuspenseInfiniteQuery({
    queryKey: notificationKeys.list(category, datePreset),
    queryFn: ({ pageParam }) => listNotifications(client, { category, datePreset, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({
      notifications: data.pages.flatMap((p) => (p.items ?? []).map(mapNotification)),
    }),
  })
}

/**
 * Unread notification counts. Non-suspense; seeded from
 * `GET /notifications/unread-counts` and updated live from the
 * `NOTIFICATION_BADGE` socket event (`{ category, unreadCounts }`).
 */
export function useNotificationBadge() {
  const client = useApi()
  const qc = useQueryClient()
  useSocketEvent('NOTIFICATION_BADGE', (data) => {
    if (data?.unreadCounts) {
      qc.setQueryData(notificationKeys.counts(), data.unreadCounts)
    } else {
      qc.invalidateQueries({ queryKey: notificationKeys.counts() })
    }
  })
  return useQuery({
    queryKey: notificationKeys.counts(),
    queryFn: () => getNotificationCounts(client),
    select: (res) => ({ all: res.all ?? 0, ...res }),
  })
}

/** Total unread notification count — for the header bell badge. */
export function useNotificationCount() {
  const { data } = useNotificationBadge()
  return data?.all ?? 0
}

/** Mark one or more notifications read. */
export function useMarkNotificationsRead() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (ids) => markNotificationsRead(client, Array.isArray(ids) ? ids : [ids]),
    onSuccess: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  })
}
