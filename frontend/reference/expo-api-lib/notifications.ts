/**
 * Notifications — list (with category + date filters), unread counts, mark-read. Figma 4443:12005.
 * Wired to src/modules/notifications. Each row carries a pre-rendered `templateDisplayText`, so the
 * frontend renders text directly + a category icon (actor avatars aren't hydrated in the DTO).
 *   GET /notifications?category=&datePreset= · GET /notifications/unread-counts · PUT /notifications
 */
import { useCallback } from 'react';
import { useApiClient } from './api';
import type { ComponentProps } from 'react';
import type { Icon } from '@hatch/ui';

export type NotificationCategory = 'activities' | 'connections' | 'events' | 'mentions';
export type DatePreset = 'today' | 'last_7_days' | 'last_30_days' | 'all';

export const NOTIF_CATEGORIES: { key: NotificationCategory; label: string }[] = [
  { key: 'activities', label: 'Activity' },
  { key: 'connections', label: 'Connections' },
  { key: 'events', label: 'Events' },
  { key: 'mentions', label: 'Mentions' },
];

export const DATE_PRESETS: { key: DatePreset; label: string }[] = [
  { key: 'all', label: 'All time' },
  { key: 'today', label: 'Today' },
  { key: 'last_7_days', label: 'Last 7 days' },
  { key: 'last_30_days', label: 'Last 30 days' },
];

type IconName = ComponentProps<typeof Icon>['name'];
export const CATEGORY_ICON: Record<NotificationCategory, IconName> = {
  activities: 'bell',
  connections: 'user',
  events: 'calendar',
  mentions: 'comment',
};

export type ApiNotification = {
  id: string;
  category: NotificationCategory;
  notifType: string;
  actorId: string | null;
  templateDisplayText: string;
  entityType: string;
  entityId: string;
  aggregateCount: number;
  isRead: boolean;
  createdAt: string;
};

export type UnreadCounts = { all: number; activities: number; connections: number; events: number; mentions: number };

export type NotificationVM = {
  id: string;
  category: NotificationCategory;
  text: string;
  timeAgo: string;
  isRead: boolean;
  entityType: string;
  entityId: string;
};

function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const s = Math.max(1, Math.floor((Date.now() - then) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  const w = Math.floor(d / 7);
  if (w < 5) return `${w}w`;
  return new Date(iso).toLocaleDateString();
}

export function mapNotification(n: ApiNotification): NotificationVM {
  return {
    id: n.id,
    category: n.category,
    text: n.templateDisplayText,
    timeAgo: timeAgo(n.createdAt),
    isRead: n.isRead,
    entityType: n.entityType,
    entityId: n.entityId,
  };
}

export function useNotifications() {
  const { get, put } = useApiClient();

  const list = useCallback(
    (params?: { category?: NotificationCategory; datePreset?: DatePreset }): Promise<{ items: ApiNotification[]; nextCursor?: string }> => {
      const q = new URLSearchParams();
      if (params?.category) q.set('category', params.category);
      if (params?.datePreset && params.datePreset !== 'all') q.set('datePreset', params.datePreset);
      const qs = q.toString();
      return get(`/notifications${qs ? `?${qs}` : ''}`);
    },
    [get],
  );
  const unreadCounts = useCallback((): Promise<UnreadCounts> => get('/notifications/unread-counts'), [get]);
  // The route is PUT /notifications/mark-read — PUT /notifications does not exist.
  const markRead = useCallback(
    (notificationIds: string[]): Promise<unknown> => put('/notifications/mark-read', { notificationIds }),
    [put],
  );

  return { list, unreadCounts, markRead };
}
