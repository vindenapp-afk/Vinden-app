/**
 * Notifications — list (category + date filters), unread counts, mark-read.
 * Reconciled from apps/web/src/services/notifications.js.
 *
 *   GET /notifications?category=&datePreset=&cursor=  → { items, nextCursor? }
 *   GET /notifications/unread-counts                  → { all, activities, mentions }
 *   PUT /notifications/mark-read { notificationIds }
 *
 * `client` is the object from `useApi()`.
 */
import type { ApiClient } from './client'

export const NOTIF_CATEGORIES = [
  { key: 'activities', label: 'Activity' },
  { key: 'mentions', label: 'Mentions' },
]

export const DATE_PRESETS = [
  { key: 'all', label: 'All time' },
  { key: 'today', label: 'Today' },
  { key: 'last_7_days', label: 'Last 7 days' },
  { key: 'last_30_days', label: 'Last 30 days' },
]

function timeAgo(iso: string) {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const s = Math.max(1, Math.floor((Date.now() - then) / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  const d = Math.floor(h / 24)
  if (d < 7) return `${d}d`
  const w = Math.floor(d / 7)
  if (w < 5) return `${w}w`
  return new Date(iso).toLocaleDateString()
}

/**
 * ApiNotification → the props `NotificationCard` renders. The API sends one
 * pre-rendered line (`templateDisplayText`); the card renders `segments` (rich
 * text) + `time` + `read`. `title` / `entityType` / `entityId` ride along for
 * `notificationRoute`.
 */
export function mapNotification(n: any) {
  const text = n.templateDisplayText ?? ''
  const actorName: string | null = n.actor?.name ?? null
  const others = Math.max(0, (n.aggregateCount ?? 1) - 1)
  return {
    id: n.id,
    category: n.category,
    segments: actorName
      ? [{ text: actorName, highlight: true }, { text: `${others ? ` and ${others} other${others > 1 ? 's' : ''}` : ''} ${text}` }]
      : [{ text }],
    actorName,
    actorAvatarUrl: n.actor?.avatarUrl ?? null,
    actorId: n.actor?.id ?? n.actorId ?? null,
    title: text,
    time: timeAgo(n.createdAt),
    read: n.isRead ?? false,
    notifType: n.notifType,
    entityType: n.entityType,
    entityId: n.entityId,
    aggregateCount: n.aggregateCount ?? 1,
  }
}

/** entityType/entityId → an in-app route (best effort). */
export function notificationRoute(n: any) {
  if (n.notifType === 'account.export_ready') return '/settings/data-legal'
  // Work events (verification, assessment, vouches) open the work page, where
  // the verification panel, interview and report live.
  if (typeof n.notifType === 'string' && n.notifType.startsWith('work.') && n.entityType === 'post')
    return `/work/${n.entityId}`
  switch (n.entityType) {
    case 'post': return `/posts/${n.entityId}`
    case 'comment': return `/posts/${n.entityId}`
    case 'user': return `/profile/${n.entityId}`
    case 'community': return `/community/${n.entityId}`
    default: return null
  }
}

// ---- requests ------------------------------------------------------

export function listNotifications(client: ApiClient, { category, datePreset, cursor }: { category?: string; datePreset?: string; cursor?: string } = {}) {
  const q = new URLSearchParams()
  if (category) q.set('category', category)
  if (datePreset && datePreset !== 'all') q.set('datePreset', datePreset)
  if (cursor) q.set('cursor', cursor)
  const qs = q.toString()
  return client.get(`/notifications${qs ? `?${qs}` : ''}`)
}
export const getNotificationCounts = (client: ApiClient) => client.get('/notifications/unread-counts')
export const markNotificationsRead = (client: ApiClient, notificationIds: string[]) =>
  client.put('/notifications/mark-read', { notificationIds })
