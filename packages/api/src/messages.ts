/**
 * Messaging — inbox (conversation list), thread history, send, read receipts.
 * Reconciled from frontend/src/services/messages.js, against
 * `backend/src/modules/messaging` (`conversations.controller` + `messages.controller`).
 *
 *   GET  /conversations?limit=&cursor=            → { conversations, nextCursor? }
 *   GET  /conversations/unread-counts             → { conversations: Record<id,number>, total }
 *   POST /conversations { type:'direct', targetUserId } → { conversation, created }
 *   GET  /conversations/:id/messages?before=&limit= → { messages, nextBefore? } (id desc)
 *   POST /conversations/:id/messages { contentType:'text', contentBody } → { message, deduped }
 *   POST /conversations/:id/read { lastReadMessageId }
 *   PATCH /conversations/:id/participants/me { isMuted?, isPinned?, notifLevel? }
 *
 * `client` is the object from `useApi()`.
 */
import type { ApiClient } from './client'

// ---- time helpers ----------------------------------------------------

export function shortTime(iso?: string) {
  if (!iso) return ''
  const then = new Date(iso).getTime()
  const m = Math.floor((Date.now() - then) / 60000)
  if (m < 1) return 'Now'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  const d = Math.floor(h / 24)
  if (d < 7) return new Date(then).toLocaleDateString(undefined, { weekday: 'short' })
  return new Date(then).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export function clockTime(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

export function dayLabel(iso: string) {
  const d = new Date(iso)
  const today = new Date()
  const y = new Date()
  y.setDate(today.getDate() - 1)
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  if (same(d, today)) return 'Today'
  if (same(d, y)) return 'Yesterday'
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  })
}

const AVATAR_COLORS = ['#5558F0', '#0A75A6', '#D21673', '#167F3D', '#B45309', '#7C3AED']
export function avatarColorFor(id = '') {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return AVATAR_COLORS[h % AVATAR_COLORS.length]
}

function peerName(c: any) {
  return c.peer?.name || c.title || (c.type === 'community' ? 'Community' : c.type === 'group' ? 'Group' : 'Direct message')
}

/** ApiConversation → the props `MessagesScreen` renders. */
export function mapConversation(c: any) {
  return {
    id: c.conversationId,
    type: c.type,
    name: peerName(c),
    lastMessage: c.lastMessagePreview ?? 'No messages yet',
    time: shortTime(c.lastMessageAt),
    unread: c.unreadCount ?? 0,
    isPinned: c.isPinned ?? false,
    muted: c.isMuted ?? false,
    online: !!c.peer?.isOnline,
    peerId: c.peer?.userId ?? null,
    peerUsername: c.peer?.username ?? null,
    avatarUrl: c.peer?.avatarUrl ?? null,
    avatarColor: avatarColorFor(c.conversationId),
    membersLabel: c.type === 'community' || c.type === 'group' ? 'Group' : '',
  }
}

/** Best display text for a message bubble. */
export function messageText(m: any) {
  if (m.deleted) return 'This message was deleted'
  switch (m.contentType) {
    case 'image': return '📷 Photo'
    case 'location': return '📍 Location'
    default: return m.contentBody ?? ''
  }
}

/** ApiMessage → a flat bubble VM. `meId` decides `from`. */
export function mapMessage(m: any, meId: string) {
  return {
    id: m.id,
    from: m.senderId === meId ? 'me' : 'them',
    senderId: m.senderId,
    sender: m.sender?.name ?? null,
    text: messageText(m),
    image: m.contentType === 'image' ? (m.attachmentUrl ?? null) : null,
    time: clockTime(m.createdAt),
    createdAt: m.createdAt,
    read: m.status === 'read',
    deleted: !!m.deleted,
    replyTo: m.replyTo ? { sender: m.replyTo.senderName ?? '', text: m.replyTo.snippet ?? '' } : undefined,
  }
}

// ---- requests ------------------------------------------------------

export function listConversations(client: ApiClient, cursor?: string) {
  const q = new URLSearchParams({ limit: '30' })
  if (cursor) q.set('cursor', cursor)
  return client.get(`/conversations?${q.toString()}`)
}
export const getUnreadCounts = (client: ApiClient) => client.get('/conversations/unread-counts')
export async function startDirect(client: ApiClient, targetUserId: string) {
  const res = await client.post('/conversations', { type: 'direct', targetUserId })
  return res?.conversation?.id ?? res?.conversationId ?? null
}
export function getMessages(client: ApiClient, conversationId: string, before?: string) {
  const q = new URLSearchParams({ limit: '30' })
  if (before) q.set('before', before)
  return client.get(`/conversations/${conversationId}/messages?${q.toString()}`)
}
export const sendMessage = (client: ApiClient, conversationId: string, contentBody: string) =>
  client.post(`/conversations/${conversationId}/messages`, { contentType: 'text', contentBody })
export const sendImageMessage = (client: ApiClient, conversationId: string, attachmentMediaId: string, caption?: string) =>
  client.post(`/conversations/${conversationId}/messages`, {
    contentType: 'image',
    attachmentMediaId,
    ...(caption ? { contentBody: caption } : {}),
  })
export const markRead = (client: ApiClient, conversationId: string, lastReadMessageId: string) =>
  client.post(`/conversations/${conversationId}/read`, { lastReadMessageId })
export const setConversationPrefs = (client: ApiClient, conversationId: string, prefs: Record<string, unknown>) =>
  client.patch(`/conversations/${conversationId}/participants/me`, prefs)
