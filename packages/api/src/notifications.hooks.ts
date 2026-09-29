import { useSuspenseInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import { listNotifications, getNotificationCounts, markNotificationsRead, mapNotification } from './notifications'

export const notificationKeys = {
  all: ['notifications'],
  list: (category?: string, datePreset?: string) => ['notifications', 'list', category ?? 'all', datePreset ?? 'all'],
  counts: () => ['notifications', 'counts'],
}

/**
 * `useSocketEvent` isn't available here — it's each app's own realtime
 * provider (`SocketProvider.jsx`/`.tsx`, AppState vs visibilitychange under
 * the hood) — so it's passed in rather than imported, same as `ApiProvider`
 * takes `getToken` instead of reaching for `useAuth()` itself.
 */
type UseSocketEvent = (event: string, callback: (...args: any[]) => void) => void
const noopSocketEvent: UseSocketEvent = () => {}

/** Notification list, filtered by category + date preset. Suspense, infinite. */
export function useNotificationList({ category, datePreset }: { category?: string; datePreset?: string } = {}, useSocketEvent: UseSocketEvent = noopSocketEvent) {
  const client = useApi()
  const qc = useQueryClient()
  useSocketEvent('NOTIFICATION_BADGE', () => {
    qc.invalidateQueries({ queryKey: notificationKeys.all })
  })
  return useSuspenseInfiniteQuery({
    queryKey: notificationKeys.list(category, datePreset),
    queryFn: ({ pageParam }: { pageParam?: string }) => listNotifications(client, { category, datePreset, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({ notifications: data.pages.flatMap((p: any) => (p.items ?? []).map(mapNotification)) }),
  })
}

/**
 * Unread notification counts. Non-suspense; seeded from
 * `GET /notifications/unread-counts` and updated live from the
 * `NOTIFICATION_BADGE` socket event (`{ category, unreadCounts }`) when a
 * `useSocketEvent` is passed in.
 */
export function useNotificationBadge(useSocketEvent: UseSocketEvent = noopSocketEvent) {
  const client = useApi()
  const qc = useQueryClient()
  useSocketEvent('NOTIFICATION_BADGE', (data: any) => {
    if (data?.unreadCounts) {
      qc.setQueryData(notificationKeys.counts(), data.unreadCounts)
    } else {
      qc.invalidateQueries({ queryKey: notificationKeys.counts() })
    }
  })
  return useQuery({
    queryKey: notificationKeys.counts(),
    queryFn: () => getNotificationCounts(client),
    select: (res: any) => ({ all: res.all ?? 0, ...res }),
  })
}

/** Total unread notification count — for the header bell badge. */
export function useNotificationCount(useSocketEvent: UseSocketEvent = noopSocketEvent) {
  const { data } = useNotificationBadge(useSocketEvent)
  return data?.all ?? 0
}

/** Mark one or more notifications read. */
export function useMarkNotificationsRead() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (ids: string | string[]) => markNotificationsRead(client, Array.isArray(ids) ? ids : [ids]),
    onSuccess: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  })
}
