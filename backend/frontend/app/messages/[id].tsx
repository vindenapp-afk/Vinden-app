/**
 * Message thread — history + composer. Figma 4443:12007 (DM + community variants).
 * Header: peer/group name + presence · a scroll of message bubbles (mine right/accent,
 * theirs left/surface) grouped by day, with sender labels in groups · a text composer.
 *   GET /conversations/:id/messages · POST …/messages · POST …/read
 *
 * Messages come back newest-first; we hold them oldest→newest and render a normal
 * (non-inverted) list so day separators and auto-scroll-to-latest read naturally.
 * Only text is sent here — image/location messages render as compact placeholders,
 * because their attachment media has no resolvable URL on read (a backend gap).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import {
  useMessages,
  mapConversation,
  rememberPeer,
  clockTime,
  dayLabel,
  messageText,
  type ApiMessage,
  type ConversationVM,
} from '@/lib/messages';
import { useSocket, useSocketEvent } from '@/lib/socket';

export default function ThreadScreen() {
  const theme = useTheme<Theme>();
  const params = useLocalSearchParams<{
    id: string;
    title?: string;
    peerId?: string;
    peerUsername?: string;
    type?: string;
  }>();
  const conversationId = String(params.id);
  const headerTitle = params.title || 'Conversation';
  const isGroup = params.type === 'group' || params.type === 'community';
  const {
    me,
    getMessages,
    sendMessage,
    markRead,
    searchMessages,
    sync,
    deleteMessage,
    forwardMessage,
    listConversations,
  } = useMessages();

  const listRef = useRef<FlatList<ApiMessage>>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ApiMessage[]>([]); // oldest → newest
  const [cursor, setCursor] = useState<string | undefined>(undefined); // "before" for older
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<ApiMessage[] | null>(null);
  const [forwarding, setForwarding] = useState<ApiMessage | null>(null);
  const [targets, setTargets] = useState<ConversationVM[]>([]);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const socket = useSocket();

  const isMine = useCallback(
    (m: ApiMessage) => (myId ? m.senderId === myId : m.status !== undefined),
    [myId],
  );

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
  }, []);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [mineId, res] = await Promise.all([me().catch(() => null), getMessages(conversationId)]);
      setMyId(mineId);
      const asc = [...(res.messages ?? [])].reverse();
      setMessages(asc);
      setCursor(res.nextBefore);
      setHasMore(!!res.nextBefore);
      // Teach the inbox peer-name cache from hydrated senders.
      asc.forEach((m) => m.sender && rememberPeer(m.sender.id, m.sender.name, m.sender.avatarUrl));
      const newest = asc[asc.length - 1];
      if (newest) markRead(conversationId, newest.id).catch(() => {});
      scrollToEnd();
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this conversation.');
    } finally {
      setLoading(false);
    }
  }, [me, getMessages, markRead, conversationId, scrollToEnd]);

  useEffect(() => {
    load();
  }, [load]);

  const loadOlder = useCallback(async () => {
    if (!hasMore || loadingMore || !cursor) return;
    setLoadingMore(true);
    try {
      const res = await getMessages(conversationId, cursor);
      const older = [...(res.messages ?? [])].reverse();
      older.forEach((m) => m.sender && rememberPeer(m.sender.id, m.sender.name, m.sender.avatarUrl));
      setMessages((prev) => [...older, ...prev]);
      setCursor(res.nextBefore);
      setHasMore(!!res.nextBefore);
    } catch {
      /* keep what we have */
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, cursor, getMessages, conversationId]);

  // Join the conversation room so typing + live events reach this screen.
  useEffect(() => {
    if (!socket?.connected) return;
    socket.emit('CONVERSATION_OPEN', { conversationId });
    return () => {
      socket.emit('CONVERSATION_CLOSE', { conversationId });
    };
  }, [socket?.connected, conversationId]);

  // Live message delivery via WebSocket (replaces 10s poll).
  useSocketEvent('MESSAGE_NEW', useCallback((data: any) => {
    if (data?.conversationId !== conversationId) return;
    const msg: ApiMessage = data.message ?? data;
    if (msg.sender) rememberPeer(msg.sender.id, msg.sender.name, msg.sender.avatarUrl);
    setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    markRead(conversationId, msg.id).catch(() => {});
    scrollToEnd();
  }, [conversationId, markRead, scrollToEnd]));

  useSocketEvent('MESSAGE_UPDATED', useCallback((data: any) => {
    if (data?.conversationId !== conversationId) return;
    setMessages((prev) => prev.map((m) => m.id === data.messageId ? { ...m, ...data.patch } : m));
  }, [conversationId]));

  useSocketEvent('MESSAGE_DELETED', useCallback((data: any) => {
    if (data?.conversationId !== conversationId) return;
    setMessages((prev) => prev.map((m) => m.id === data.messageId ? { ...m, deleted: true } : m));
  }, [conversationId]));

  // Typing indicators.
  useSocketEvent('TYPING', useCallback((data: { conversationId: string; userId: string; isTyping: boolean }) => {
    if (data.conversationId !== conversationId) return;
    if (data.userId === myId) return;
    setTypingUsers((prev) =>
      data.isTyping
        ? prev.includes(data.userId) ? prev : [...prev, data.userId]
        : prev.filter((u) => u !== data.userId),
    );
  }, [conversationId, myId]));

  // Clear stale typing indicators after 5s (in case TYPING_STOP is lost).
  const typingTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  useSocketEvent('TYPING', useCallback((data: { conversationId: string; userId: string; isTyping: boolean }) => {
    if (data.conversationId !== conversationId || data.userId === myId) return;
    const existing = typingTimers.current.get(data.userId);
    if (existing) clearTimeout(existing);
    if (data.isTyping) {
      typingTimers.current.set(
        data.userId,
        setTimeout(() => setTypingUsers((prev) => prev.filter((u) => u !== data.userId)), 5000),
      );
    } else {
      typingTimers.current.delete(data.userId);
    }
  }, [conversationId, myId]));

  // Emit typing events as the user types.
  const typingRef = useRef(false);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onTextChange = useCallback((v: string) => {
    setText(v);
    if (!socket?.connected) return;
    if (!typingRef.current && v.trim()) {
      typingRef.current = true;
      socket.emit('TYPING_START', { conversationId });
    }
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => {
      if (typingRef.current) {
        typingRef.current = false;
        socket.emit('TYPING_STOP', { conversationId });
      }
    }, 3000);
  }, [socket, conversationId]);

  // Fallback: if the socket is down, poll every 15s so messaging still works.
  useEffect(() => {
    if (loading || socket?.connected) return;
    const tick = async () => {
      const newest = messages[messages.length - 1]?.id;
      if (!newest) return;
      try {
        const res = await sync(newest);
        const ours = (res.messages ?? []).filter((m) => m.conversationId === conversationId);
        if (ours.length === 0) return;
        setMessages((prev) => {
          const known = new Set(prev.map((m) => m.id));
          const added = ours.filter((m) => !known.has(m.id));
          return added.length ? [...prev, ...added] : prev;
        });
        const last = ours[ours.length - 1];
        if (last) markRead(conversationId, last.id).catch(() => {});
        scrollToEnd();
      } catch { /* next tick */ }
    };
    const timer = setInterval(tick, 15_000);
    return () => clearInterval(timer);
  }, [loading, socket?.connected, messages, sync, conversationId, markRead, scrollToEnd]);

  const runSearch = useCallback(
    async (q: string) => {
      const term = q.trim();
      if (term.length < 1) {
        setHits(null);
        return;
      }
      try {
        const res = await searchMessages(conversationId, term);
        setHits(res.messages ?? []);
      } catch {
        setHits([]);
      }
    },
    [searchMessages, conversationId],
  );

  /** Long-press a bubble: delete (yours, either scope) or forward (anyone's). */
  const openMessageOptions = (m: ApiMessage) => {
    if (m.deleted) return;
    const mine = isMine(m);
    const buttons: any[] = [
      {
        text: 'Forward',
        onPress: async () => {
          try {
            const res = await listConversations();
            setTargets((res.conversations ?? []).map(mapConversation).filter((c) => c.id !== conversationId));
            setForwarding(m);
          } catch (e: any) {
            Alert.alert('Could not load conversations', e?.message ?? 'Please try again.');
          }
        },
      },
    ];
    if (mine) {
      buttons.push({
        text: 'Delete for everyone',
        style: 'destructive',
        onPress: () => removeMessage(m, 'everyone'),
      });
    }
    buttons.push({ text: 'Delete for me', style: 'destructive', onPress: () => removeMessage(m, 'self') });
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Message', undefined, buttons);
  };

  const removeMessage = async (m: ApiMessage, scope: 'self' | 'everyone') => {
    const snapshot = messages;
    setMessages((prev) =>
      scope === 'everyone'
        ? prev.map((x) => (x.id === m.id ? { ...x, deleted: true } : x))
        : prev.filter((x) => x.id !== m.id),
    );
    try {
      await deleteMessage(m.id, scope);
    } catch (e: any) {
      setMessages(snapshot);
      Alert.alert('Could not delete', e?.message ?? 'Please try again.');
    }
  };

  const doForward = async (target: ConversationVM) => {
    if (!forwarding) return;
    const msg = forwarding;
    setForwarding(null);
    try {
      await forwardMessage(msg.id, [target.id]);
      Alert.alert('Forwarded', `Sent to ${target.title}.`);
    } catch (e: any) {
      Alert.alert('Could not forward', e?.message ?? 'Please try again.');
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setText('');
    if (typingRef.current && socket?.connected) {
      typingRef.current = false;
      socket.emit('TYPING_STOP', { conversationId });
    }
    try {
      const { message } = await sendMessage(conversationId, body);
      setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
      scrollToEnd();
      markRead(conversationId, message.id).catch(() => {});
    } catch (e: any) {
      setText(body); // restore so the user doesn't lose their message
      setError(e?.message ?? 'Message failed to send.');
    } finally {
      setSending(false);
    }
  };

  const canSend = text.trim().length > 0 && !sending;

  const statusLabel = (m: ApiMessage): string => {
    switch (m.status) {
      case 'read':
        return 'Read';
      case 'delivered':
        return 'Delivered';
      case 'sent':
        return 'Sent';
      default:
        return '';
    }
  };

  const renderItem = ({ item, index }: { item: ApiMessage; index: number }) => {
    const mine = isMine(item);
    const prev = messages[index - 1];
    const showDay = !prev || dayLabel(prev.createdAt) !== dayLabel(item.createdAt);
    // In a group, label the sender above the first of their run of incoming messages.
    const showSender =
      isGroup && !mine && (!prev || prev.senderId !== item.senderId || showDay);
    const isMedia = item.contentType === 'image' || item.contentType === 'location';

    return (
      <Pressable
        onLongPress={() => openMessageOptions(item)}
        delayLongPress={250}
        accessibilityRole="button"
        accessibilityLabel="Message options"
      >
      <Box paddingHorizontal={4}>
        {showDay ? (
          <Box alignItems="center" paddingVertical={3}>
            <Box backgroundColor="surfaceHover" borderRadius="full" paddingHorizontal={3} paddingVertical={1}>
              <Text variant="caption" color="textMuted">{dayLabel(item.createdAt)}</Text>
            </Box>
          </Box>
        ) : null}

        <Box flexDirection="row" justifyContent={mine ? 'flex-end' : 'flex-start'} gap={2} marginBottom={1.5}>
          {isGroup && !mine ? (
            <Box width={28}>
              {showSender ? <CircleAvatar size={28} name={item.sender?.name ?? '?'} uri={item.sender?.avatarUrl ?? undefined} /> : null}
            </Box>
          ) : null}

          <Box style={{ maxWidth: '78%' }}>
            {showSender ? (
              <Text variant="caption" color="textMuted" style={{ marginBottom: 2, marginLeft: 4 }}>
                {item.sender?.name ?? 'Member'}
              </Text>
            ) : null}
            <Box
              backgroundColor={mine ? 'accent' : 'surface'}
              borderWidth={mine ? 0 : 1}
              borderColor="border"
              borderRadius={5}
              paddingHorizontal={3}
              paddingVertical={2}
              gap={1}
            >
              {item.replyTo && !item.replyTo.deleted ? (
                <Box borderLeftWidth={2} borderColor={mine ? 'onAccent' : 'accent'} paddingLeft={2} marginBottom={1}>
                  <Text variant="caption" color={mine ? 'onAccent' : 'textMuted'} numberOfLines={1} style={{ opacity: 0.85 }}>
                    {item.replyTo.snippet ?? ''}
                  </Text>
                </Box>
              ) : null}

              {isMedia ? (
                <Box flexDirection="row" alignItems="center" gap={2}>
                  <Icon name={item.contentType === 'image' ? 'image' : 'location'} size="sm" color={mine ? 'onAccent' : 'textMuted'} />
                  <Text variant="body" color={mine ? 'onAccent' : 'text'} style={{ fontSize: 14 }}>{messageText(item)}</Text>
                </Box>
              ) : (
                <Text
                  variant="body"
                  color={mine ? 'onAccent' : 'text'}
                  style={{ fontStyle: item.deleted ? 'italic' : 'normal', opacity: item.deleted ? 0.7 : 1 }}
                >
                  {messageText(item)}
                </Text>
              )}

              <Box flexDirection="row" alignItems="center" justifyContent="flex-end" gap={1}>
                <Text variant="caption" color={mine ? 'onAccent' : 'textSubtle'} style={{ fontSize: 10, opacity: 0.9 }}>
                  {clockTime(item.createdAt)}
                </Text>
                {mine && statusLabel(item) ? (
                  <Text variant="caption" color="onAccent" style={{ fontSize: 10, opacity: 0.9 }}>· {statusLabel(item)}</Text>
                ) : null}
              </Box>
            </Box>
          </Box>
        </Box>
      </Box>
      </Pressable>
    );
  };

  const subtitle = isGroup
    ? params.type === 'community'
      ? 'Community'
      : 'Group'
    : 'Direct message';

  const openPeerProfile = () => {
    if (!params.peerUsername) return;
    router.push({ pathname: '/profile/[username]', params: { username: params.peerUsername } });
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* Header */}
        <Box flexDirection="row" alignItems="center" gap={2} paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Pressable
            onPress={openPeerProfile}
            disabled={!params.peerUsername}
            accessibilityRole={params.peerUsername ? 'button' : undefined}
            accessibilityLabel={params.peerUsername ? `View ${headerTitle}'s profile` : undefined}
            style={{ flex: 1 }}
          >
            <Box flexDirection="row" alignItems="center" gap={2}>
              <CircleAvatar size={36} name={headerTitle} />
              <Box flex={1}>
                <Text variant="bodyStrong" numberOfLines={1}>{headerTitle}</Text>
                <Text variant="caption" color="textMuted" numberOfLines={1}>{subtitle}</Text>
              </Box>
            </Box>
          </Pressable>
          <IconButton
            name="search"
            accessibilityLabel={searching ? 'Close search' : 'Search this conversation'}
            variant={searching ? 'soft' : 'ghost'}
            color={searching ? 'accent' : 'neutral'}
            size={2}
            onPress={() => {
              setSearching((s) => !s);
              setQuery('');
              setHits(null);
            }}
          />
          <IconButton
            name="settings"
            accessibilityLabel="Conversation info"
            variant="ghost"
            color="neutral"
            size={2}
            onPress={() =>
              router.push({
                pathname: '/messages/info',
                params: { id: conversationId, title: headerTitle, type: params.type ?? 'direct' },
              })
            }
          />
        </Box>

        {/* In-thread search */}
        {searching ? (
          <Box paddingHorizontal={4} paddingVertical={2} borderBottomWidth={1} borderColor="border" gap={2}>
            <TextInput
              placeholder="Search in conversation"
              placeholderTextColor={theme.colors.textSubtle}
              value={query}
              onChangeText={(v) => {
                setQuery(v);
                runSearch(v);
              }}
              autoFocus
              accessibilityLabel="Search in conversation"
              style={{
                fontSize: 15,
                color: theme.colors.text,
                paddingVertical: 8,
                paddingHorizontal: 12,
                borderWidth: 1,
                borderColor: theme.colors.border,
                borderRadius: 999,
              }}
            />
            {hits ? (
              <Text variant="caption" color="textMuted">
                {hits.length === 0 ? 'No matches' : `${hits.length} match${hits.length === 1 ? '' : 'es'}`}
              </Text>
            ) : null}
          </Box>
        ) : null}

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={0}>
          {loading ? (
            <Box flex={1} alignItems="center" justifyContent="center">
              <ActivityIndicator color={theme.colors.accent} />
            </Box>
          ) : (
            <FlatList removeClippedSubviews={false}
              ref={listRef}
              // While searching, the list becomes the result set.
              data={hits ?? messages}
              keyExtractor={(m) => m.id}
              renderItem={renderItem}
              contentContainerStyle={messages.length === 0 ? { flexGrow: 1 } : { paddingVertical: 8 }}
              showsVerticalScrollIndicator={false}
              onEndReachedThreshold={0.4}
              onScrollBeginDrag={loadOlder}
              ListHeaderComponent={
                hasMore ? (
                  <Box alignItems="center" paddingVertical={2}>
                    {loadingMore ? <ActivityIndicator color={theme.colors.accent} /> : <Text variant="caption" color="textSubtle">Pull to load earlier messages</Text>}
                  </Box>
                ) : null
              }
              ListEmptyComponent={
                error ? (
                  <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
                    <Icon name="eyeOff" size="lg" color="textMuted" />
                    <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error}</Text>
                  </Box>
                ) : (
                  <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
                    <Icon name="comment" size="lg" color="textSubtle" />
                    <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>No messages yet. Say hello 👋</Text>
                  </Box>
                )
              }
            />
          )}

          {/* Typing indicator */}
          {typingUsers.length > 0 ? (
            <Box paddingHorizontal={4} paddingVertical={1}>
              <Text variant="caption" color="textMuted">
                {typingUsers.length === 1 ? 'Someone is typing…' : `${typingUsers.length} people typing…`}
              </Text>
            </Box>
          ) : null}

          {/* Composer */}
          <Box flexDirection="row" alignItems="center" gap={2} paddingHorizontal={3} paddingVertical={2} borderTopWidth={1} borderColor="border">
            <Box
              flex={1}
              flexDirection="row"
              alignItems="center"
              borderWidth={1}
              borderColor="border"
              borderRadius="full"
              paddingHorizontal={4}
              paddingVertical={1}
            >
              <TextInput
                placeholder="Write a message…"
                placeholderTextColor={theme.colors.textSubtle}
                value={text}
                onChangeText={onTextChange}
                multiline
                accessibilityLabel="Write a message"
                style={{ flex: 1, fontSize: 15, lineHeight: 20, color: theme.colors.text, paddingVertical: 8, maxHeight: 120 }}
              />
            </Box>
            <IconButton
              name="send"
              accessibilityLabel="Send message"
              variant="solid"
              color="accent"
              size={3}
              disabled={!canSend}
              onPress={send}
            />
          </Box>
        </KeyboardAvoidingView>

        {/* Forward picker */}
        <Modal visible={!!forwarding} transparent animationType="slide" onRequestClose={() => setForwarding(null)}>
          <Box flex={1} justifyContent="flex-end" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
            <Pressable
              onPress={() => setForwarding(null)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss"
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            />
            <Box backgroundColor="bg" borderTopLeftRadius={6} borderTopRightRadius={6} style={{ maxHeight: '70%' }}>
              <SafeAreaView edges={['bottom']}>
                <Box alignItems="center" paddingTop={3} paddingBottom={2}>
                  <Box width={40} height={5} borderRadius="full" backgroundColor="surfaceActive" />
                </Box>
                <Box paddingHorizontal={4} paddingBottom={2}>
                  <Text variant="title">Forward to…</Text>
                </Box>
                <FlatList removeClippedSubviews={false}
                  data={targets}
                  keyExtractor={(c) => c.id}
                  renderItem={({ item }) => (
                    <Pressable onPress={() => doForward(item)} accessibilityRole="button" accessibilityLabel={`Forward to ${item.title}`}>
                      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
                        <CircleAvatar size={40} name={item.title} uri={item.avatarUrl ?? undefined} />
                        <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{item.title}</Text>
                        <Icon name="send" size="sm" color="accent" />
                      </Box>
                    </Pressable>
                  )}
                  ListEmptyComponent={
                    <Box padding={8} alignItems="center">
                      <Text variant="body" color="textMuted">No other conversations yet.</Text>
                    </Box>
                  }
                />
              </SafeAreaView>
            </Box>
          </Box>
        </Modal>
      </SafeAreaView>
    </Box>
  );
}
