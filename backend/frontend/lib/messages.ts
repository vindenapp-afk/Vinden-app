/**
 * Messaging — inbox (conversation list), thread history, send, read receipts —
 * wired to src/modules/messaging (conversations.controller + messages.controller).
 *
 * Backend shapes:
 *   GET  /conversations                 → { conversations: ApiConversation[], nextCursor? }
 *   GET  /conversations/unread-counts   → { conversations: Record<id,number>, total }
 *   POST /conversations {type:'direct', targetUserId} → { conversation, created }
 *   GET  /conversations/:id/messages    → { messages: ApiMessage[], nextBefore? } (id desc)
 *   POST /conversations/:id/messages    → { message, deduped }   (text only here)
 *   POST /conversations/:id/read {lastReadMessageId} → ok
 *
 * Peer identity: the inbox hydrates each direct conversation's `peer` with
 * `{ userId, username, name, avatarUrl, isOnline }`, so rows render a real person
 * without paging their thread first. The module-scope cache below is still fed
 * from threads and search, and covers rows the server couldn't hydrate.
 */
import { useCallback } from 'react';
import { useApiClient } from './api';

export type ConversationType = 'direct' | 'group' | 'community';

/** GET /conversations item (message-flow.listInbox). */
export type ApiConversation = {
  conversationId: string;
  type: ConversationType;
  title: string | null;
  avatarMediaId: string | null;
  communityId: string | null;
  isPinned: boolean;
  isMuted: boolean;
  notifLevel: string;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  unreadCount: number;
  peer?: {
    userId: string;
    isOnline: boolean;
    name: string | null;
    username: string | null;
    avatarUrl: string | null;
  };
};

export type MessageSender = {
  id: string;
  name: string | null;
  username: string | null;
  avatarUrl: string | null;
};

/** GET /conversations/:id/messages item (toDto + hydrate). */
export type ApiMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  contentType?: 'text' | 'image' | 'location' | 'system';
  contentBody?: string | null;
  attachmentMediaId?: string | null;
  location?: { lat: number; lng: number } | null;
  replyToMessageId?: string | null;
  createdAt: string;
  deleted: boolean;
  sender?: MessageSender;
  replyTo?: { id: string; deleted?: boolean; senderId?: string; snippet?: string };
  status?: 'sent' | 'delivered' | 'read';
};

// ---- Peer-name cache -------------------------------------------------------
// In-memory only (module scope): learned as the user browses. Cheap and avoids
// inventing a lookup the backend doesn't offer.
const peerCache = new Map<string, { name: string; avatarUrl: string | null }>();

export function rememberPeer(userId: string, name?: string | null, avatarUrl?: string | null) {
  if (!userId || !name) return;
  peerCache.set(userId, { name, avatarUrl: avatarUrl ?? null });
}
export function knownPeer(userId?: string): { name: string; avatarUrl: string | null } | undefined {
  return userId ? peerCache.get(userId) : undefined;
}

// ---- View models -----------------------------------------------------------
export type ConversationVM = {
  id: string;
  type: ConversationType;
  title: string; // resolved display name
  subtitle: string; // last message preview
  timeLabel: string; // "2h", "Now", "Mon"
  unreadCount: number;
  isPinned: boolean;
  isMuted: boolean;
  online: boolean;
  peerId?: string;
  peerUsername?: string; // present on DMs → the row can open their profile
  avatarUrl: string | null; // resolved peer avatar when known (else placeholder by initials)
  accent: 'accent' | 'success' | 'warning' | 'error';
};

const ACCENTS: ConversationVM['accent'][] = ['accent', 'success', 'warning', 'error'];
function accentFor(id: string): ConversationVM['accent'] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return ACCENTS[h % ACCENTS.length];
}

/** Compact relative time — "Now", "5m", "2h", "Mon", "12 Mar". */
export function shortTime(iso: string | null): string {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'Now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return new Date(then).toLocaleDateString(undefined, { weekday: 'short' });
  return new Date(then).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** Clock label for a message bubble — "7:04 PM". */
export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** Day heading for the thread separators — "Today" / "Yesterday" / "12 March". */
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'Today';
  if (same(d, y)) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

export function mapConversation(c: ApiConversation): ConversationVM {
  const cached = c.type === 'direct' ? knownPeer(c.peer?.userId) : undefined;
  const peerName = c.peer?.name ?? cached?.name ?? null;
  const peerAvatar = c.peer?.avatarUrl ?? cached?.avatarUrl ?? null;
  const title =
    c.type === 'direct'
      ? peerName ?? c.title ?? 'Direct message'
      : c.title ?? (c.type === 'community' ? 'Community' : 'Group');
  return {
    id: c.conversationId,
    type: c.type,
    title,
    subtitle: c.lastMessagePreview ?? 'No messages yet',
    timeLabel: shortTime(c.lastMessageAt),
    unreadCount: c.unreadCount,
    isPinned: c.isPinned,
    isMuted: c.isMuted,
    online: !!c.peer?.isOnline,
    peerId: c.peer?.userId,
    peerUsername: c.peer?.username ?? undefined,
    avatarUrl: peerAvatar,
    accent: accentFor(c.conversationId),
  };
}

/** Best display text for a message row/bubble. */
export function messageText(m: ApiMessage): string {
  if (m.deleted) return 'This message was deleted';
  switch (m.contentType) {
    case 'image':
      return '📷 Photo';
    case 'location':
      return '📍 Location';
    case 'system':
      return m.contentBody ?? '';
    default:
      return m.contentBody ?? '';
  }
}

export type ParticipantRole = 'member' | 'admin';
export type NotifLevel = 'all' | 'mentions';

export type ConversationPrefs = {
  isMuted?: boolean;
  isPinned?: boolean;
  notifLevel?: NotifLevel;
  showReadReceipts?: boolean;
};

export type ConversationPatch = {
  title?: string;
  avatarMediaId?: string | null;
  sendPermission?: 'everyone' | 'admins';
  addPermission?: 'everyone' | 'admins';
};

export function useMessages() {
  const { get, post, put, patch, delete: del } = useApiClient();

  /** The signed-in app user id (UUIDv7), via the routing-decision endpoint. */
  const me = useCallback(async (): Promise<string | null> => {
    const res = (await get('/auth/me')) as { user?: { id?: string } };
    return res.user?.id ?? null;
  }, [get]);

  const listConversations = useCallback(
    (cursor?: string): Promise<{ conversations: ApiConversation[]; nextCursor?: string }> => {
      const q = new URLSearchParams({ limit: '30' });
      if (cursor) q.set('cursor', cursor);
      return get(`/conversations?${q.toString()}`);
    },
    [get],
  );

  const unreadCounts = useCallback(
    (): Promise<{ conversations: Record<string, number>; total: number }> =>
      get('/conversations/unread-counts'),
    [get],
  );

  const startDirect = useCallback(
    async (targetUserId: string): Promise<string> => {
      const res = (await post('/conversations', { type: 'direct', targetUserId })) as {
        conversation: { id: string };
        created: boolean;
      };
      return res.conversation.id;
    },
    [post],
  );

  const getMessages = useCallback(
    (conversationId: string, before?: string): Promise<{ messages: ApiMessage[]; nextBefore?: string }> => {
      const q = new URLSearchParams({ limit: '30' });
      if (before) q.set('before', before);
      return get(`/conversations/${conversationId}/messages?${q.toString()}`);
    },
    [get],
  );

  const sendMessage = useCallback(
    (conversationId: string, contentBody: string): Promise<{ message: ApiMessage; deduped: boolean }> =>
      post(`/conversations/${conversationId}/messages`, { contentType: 'text', contentBody }),
    [post],
  );

  const markRead = useCallback(
    (conversationId: string, lastReadMessageId: string): Promise<unknown> =>
      post(`/conversations/${conversationId}/read`, { lastReadMessageId }),
    [post],
  );

  // ---- Groups --------------------------------------------------------------
  const startGroup = useCallback(
    async (title: string, memberIds: string[]): Promise<string> => {
      const res = (await post('/conversations', { type: 'group', title, memberIds })) as {
        conversation: { id: string };
      };
      return res.conversation.id;
    },
    [post],
  );
  /** Admin-only: rename, re-icon, or change who may send/add. */
  const patchConversation = useCallback(
    (conversationId: string, body: ConversationPatch): Promise<unknown> =>
      patch(`/conversations/${conversationId}`, body),
    [patch],
  );
  /** Per-user prefs (mute/pin/notif level) — any participant, own row only. */
  const setMyPrefs = useCallback(
    (conversationId: string, prefs: ConversationPrefs): Promise<unknown> =>
      patch(`/conversations/${conversationId}/participants/me`, prefs),
    [patch],
  );
  const addParticipants = useCallback(
    (conversationId: string, userIds: string[]): Promise<unknown> =>
      post(`/conversations/${conversationId}/participants`, { userIds }),
    [post],
  );
  /** Removing yourself is how you leave a group. */
  const removeParticipant = useCallback(
    (conversationId: string, userId: string): Promise<unknown> =>
      del(`/conversations/${conversationId}/participants/${userId}`),
    [del],
  );
  const setParticipantRole = useCallback(
    (conversationId: string, userId: string, role: ParticipantRole): Promise<unknown> =>
      patch(`/conversations/${conversationId}/participants/${userId}/role`, { role }),
    [patch],
  );
  /** The community's own conversation — the chat behind a community. */
  const communityConversation = useCallback(
    (communityId: string): Promise<{ conversationId?: string; conversation?: { id: string } }> =>
      get(`/communities/${communityId}/conversation`),
    [get],
  );

  // ---- Message actions -----------------------------------------------------
  const searchMessages = useCallback(
    (conversationId: string, q: string): Promise<{ messages: ApiMessage[] }> =>
      get(`/conversations/${conversationId}/messages/search?q=${encodeURIComponent(q)}`),
    [get],
  );
  /**
   * Delta sync since a message id — how the thread picks up messages that arrived
   * while it was open, until a websocket client exists.
   */
  const sync = useCallback(
    (sinceId?: string): Promise<{ messages: ApiMessage[]; nextSinceId?: string }> =>
      get(`/messages/sync${sinceId ? `?since_id=${sinceId}` : ''}`),
    [get],
  );
  const deleteMessage = useCallback(
    (messageId: string, scope: 'self' | 'everyone' = 'self'): Promise<unknown> =>
      del(`/messages/${messageId}?scope=${scope}`),
    [del],
  );
  const forwardMessage = useCallback(
    (messageId: string, targetConversationIds: string[]): Promise<unknown> =>
      post(`/messages/${messageId}/forward`, { targetConversationIds }),
    [post],
  );

  // ---- Push devices --------------------------------------------------------
  const registerDevice = useCallback(
    (platform: 'ios' | 'android', pushToken: string): Promise<unknown> =>
      put('/devices', { platform, pushToken }),
    [put],
  );
  const unregisterDevice = useCallback(
    (pushToken: string): Promise<unknown> => del(`/devices/${encodeURIComponent(pushToken)}`),
    [del],
  );

  return {
    me,
    listConversations,
    unreadCounts,
    startDirect,
    getMessages,
    sendMessage,
    markRead,
    startGroup,
    patchConversation,
    setMyPrefs,
    addParticipants,
    removeParticipant,
    setParticipantRole,
    communityConversation,
    searchMessages,
    sync,
    deleteMessage,
    forwardMessage,
    registerDevice,
    unregisterDevice,
  };
}
