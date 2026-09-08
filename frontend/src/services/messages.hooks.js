import { useEffect } from 'react'
import {
  useSuspenseInfiniteQuery,
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import { useSocketEvent } from '../realtime/SocketProvider.jsx'
import {
  listConversations,
  getUnreadCounts,
  getMessages,
  sendMessage,
  sendImageMessage,
  markRead,
  setConversationPrefs,
  mapConversation,
  mapMessage,
} from './messages.js'

export const messageKeys = {
  all: ['messages'],
  conversations: () => ['messages', 'conversations'],
  unread: () => ['messages', 'unread'],
  thread: (id) => ['messages', 'thread', id],
}

/** Inbox — conversation list. Suspense, infinite. Live-updated by the socket. */
export function useConversations() {
  const client = useApi()
  const qc = useQueryClient()

  const bump = () => qc.invalidateQueries({ queryKey: messageKeys.conversations() })
  useSocketEvent('CONVERSATION_NEW', bump)
  useSocketEvent('CONVERSATION_UPDATED', bump)
  useSocketEvent('MESSAGE_NEW', bump)
  useSocketEvent('UNREAD_COUNTS', () => qc.invalidateQueries({ queryKey: messageKeys.unread() }))

  return useSuspenseInfiniteQuery({
    queryKey: messageKeys.conversations(),
    queryFn: ({ pageParam }) => listConversations(client, pageParam),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({
      conversations: data.pages.flatMap((p) => (p.conversations ?? []).map(mapConversation)),
    }),
  })
}

/**
 * The mapped inbox row for one conversation, read from the conversations
 * cache (non-suspense — returns null until the inbox has loaded once).
 */
export function useConversationMeta(conversationId) {
  const qc = useQueryClient()
  const cached = qc.getQueryData(messageKeys.conversations())
  const rows = (cached?.pages ?? []).flatMap((p) => p.conversations ?? [])
  const row = rows.find((c) => c.conversationId === conversationId)
  return row ? mapConversation(row) : null
}

/** Per-conversation unread counts + total. Non-suspense; live via socket. */
export function useUnreadCounts() {
  const client = useApi()
  const qc = useQueryClient()
  useSocketEvent('UNREAD_COUNTS', () => qc.invalidateQueries({ queryKey: messageKeys.unread() }))
  useSocketEvent('MESSAGE_NEW', () => qc.invalidateQueries({ queryKey: messageKeys.unread() }))
  useSocketEvent('READ_UPDATED', () => qc.invalidateQueries({ queryKey: messageKeys.unread() }))
  return useQuery({
    queryKey: messageKeys.unread(),
    queryFn: () => getUnreadCounts(client),
    select: (res) => ({ byConversation: res.conversations ?? {}, total: res.total ?? 0 }),
  })
}

/** Total unread message count — for the header badge. */
export function useTotalUnreadMessages() {
  const { data } = useUnreadCounts()
  return data?.total ?? 0
}

/**
 * A conversation's message history, oldest→newest. Suspense, infinite (older
 * pages via `nextBefore`). New messages are appended live from `MESSAGE_NEW`
 * (deduped by id), and the thread is marked read as they arrive.
 */
export function useThread(conversationId, meId) {
  const client = useApi()
  const qc = useQueryClient()
  const key = messageKeys.thread(conversationId)

  const query = useSuspenseInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => getMessages(client, conversationId, pageParam),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextBefore ?? undefined,
    select: (data) => {
      // Server returns id-desc per page; flatten newest→oldest then reverse.
      const flat = data.pages.flatMap((p) => p.messages ?? [])
      const seen = new Set()
      const ordered = []
      for (const m of flat) {
        if (seen.has(m.id)) continue
        seen.add(m.id)
        ordered.push(m)
      }
      ordered.reverse()
      return { messages: ordered.map((m) => mapMessage(m, meId)), raw: ordered }
    },
  })

  useSocketEvent('MESSAGE_NEW', (data) => {
    const msg = data?.message ?? data
    if (!msg || msg.conversationId !== conversationId) return
    qc.setQueryData(key, (old) => {
      if (!old?.pages?.length) return old
      const firstPage = old.pages[0]
      if ((firstPage.messages ?? []).some((m) => m.id === msg.id)) return old
      // Page 0 holds the newest (id-desc) — prepend there.
      const pages = [...old.pages]
      pages[0] = { ...firstPage, messages: [msg, ...(firstPage.messages ?? [])] }
      return { ...old, pages }
    })
    qc.invalidateQueries({ queryKey: messageKeys.conversations() })
  })
  useSocketEvent('MESSAGE_UPDATED', () => qc.invalidateQueries({ queryKey: key }))
  useSocketEvent('MESSAGE_DELETED', () => qc.invalidateQueries({ queryKey: key }))

  return query
}

/**
 * Send a message (REST). The gateway echoes it back via MESSAGE_NEW.
 * `mutate(contentBody)` sends text; `sendImage({ attachmentMediaId, caption })`
 * sends an image.
 */
export function useSendMessage(conversationId) {
  const client = useApi()
  const qc = useQueryClient()

  const splice = (res) => {
    const msg = res?.message
    if (msg) {
      qc.setQueryData(messageKeys.thread(conversationId), (old) => {
        if (!old?.pages?.length) return old
        const firstPage = old.pages[0]
        if ((firstPage.messages ?? []).some((m) => m.id === msg.id)) return old
        const pages = [...old.pages]
        pages[0] = { ...firstPage, messages: [msg, ...(firstPage.messages ?? [])] }
        return { ...old, pages }
      })
    }
    qc.invalidateQueries({ queryKey: messageKeys.conversations() })
  }

  const mutation = useMutation({
    mutationFn: (contentBody) => sendMessage(client, conversationId, contentBody),
    onSuccess: splice,
  })
  const imageMutation = useMutation({
    mutationFn: ({ attachmentMediaId, caption }) =>
      sendImageMessage(client, conversationId, attachmentMediaId, caption),
    onSuccess: splice,
  })
  return { ...mutation, sendImage: imageMutation.mutate, isSendingImage: imageMutation.isPending }
}

/** Mark a conversation read up to `lastReadMessageId`. */
export function useMarkRead(conversationId) {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (lastReadMessageId) => markRead(client, conversationId, lastReadMessageId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: messageKeys.unread() })
      qc.invalidateQueries({ queryKey: messageKeys.conversations() })
    },
  })
}

/** Mute / pin toggles for the current viewer's participant row. */
export function useConversationPrefs(conversationId) {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (prefs) => setConversationPrefs(client, conversationId, prefs),
    onSuccess: () => qc.invalidateQueries({ queryKey: messageKeys.conversations() }),
  })
}

/**
 * Emit CONVERSATION_OPEN on mount / CONVERSATION_CLOSE on unmount so the
 * gateway routes typing + delivery for this thread. Pass the raw socket emit.
 */
export function useConversationPresence(emit, conversationId) {
  useEffect(() => {
    if (!conversationId) return undefined
    emit('CONVERSATION_OPEN', { conversationId })
    return () => emit('CONVERSATION_CLOSE', { conversationId })
  }, [emit, conversationId])
}
