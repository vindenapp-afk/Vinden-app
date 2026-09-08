/**
 * Messages — conversation list (inbox). Figma 4443:12007.
 * Rows: avatar (+ online dot) · name · last-message preview · time · unread badge.
 * A search icon reveals an inline field that filters the list; a compose button starts
 * a new direct message. Tapping a row opens the thread; tapping a DM avatar opens
 * that person's profile.
 *   GET /conversations (peer name/avatar/username hydrated server-side)
 */
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton, TextField } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { CircleAvatar } from '@/components/home/CircleAvatar';
import {
  useMessages,
  mapConversation,
  rememberPeer,
  type ApiConversation,
  type ConversationVM,
} from '@/lib/messages';
import { useSocketEvent } from '@/lib/socket';

export default function MessagesScreen() {
  const theme = useTheme<Theme>();
  const { listConversations } = useMessages();
  const [raw, setRaw] = useState<ApiConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await listConversations();
      const list = res.conversations ?? [];
      setRaw(list);
      // Seed the shared cache so threads opened from here already know the peer.
      list.forEach((c) => c.peer && rememberPeer(c.peer.userId, c.peer.name, c.peer.avatarUrl));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load messages.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [listConversations]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Live updates: new conversations, message previews, and unread changes.
  useSocketEvent('CONVERSATION_NEW', useCallback(() => { load(); }, [load]));
  useSocketEvent('CONVERSATION_UPDATED', useCallback(() => { load(); }, [load]));
  useSocketEvent('MESSAGE_NEW', useCallback(() => { load(); }, [load]));
  useSocketEvent('UNREAD_COUNTS', useCallback(() => { load(); }, [load]));

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);

  const items: ConversationVM[] = useMemo(() => {
    const mapped = raw.map(mapConversation);
    const q = query.trim().toLowerCase();
    if (!q) return mapped;
    return mapped.filter(
      (c) => c.title.toLowerCase().includes(q) || c.subtitle.toLowerCase().includes(q),
    );
  }, [raw, query]);

  const openThread = (c: ConversationVM) => {
    router.push({
      pathname: '/messages/[id]',
      params: {
        id: c.id,
        title: c.title,
        peerId: c.peerId ?? '',
        peerUsername: c.peerUsername ?? '',
        type: c.type,
      },
    });
  };

  const openPeer = (c: ConversationVM) => {
    if (!c.peerUsername) return openThread(c);
    router.push({ pathname: '/profile/[username]', params: { username: c.peerUsername } });
  };

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Top bar */}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={2} paddingVertical={1} borderBottomWidth={1} borderColor="border">
          <IconButton name="chevronLeft" accessibilityLabel="Back" variant="ghost" color="neutral" size={2} onPress={() => router.back()} />
          <Text variant="title">Messages</Text>
          <Box flexDirection="row" alignItems="center">
            <IconButton
              name="search"
              accessibilityLabel={searching ? 'Close search' : 'Search messages'}
              variant={searching ? 'soft' : 'ghost'}
              color={searching ? 'accent' : 'neutral'}
              size={2}
              onPress={() => {
                setSearching((s) => !s);
                setQuery('');
              }}
            />
            <IconButton name="edit" accessibilityLabel="New message" variant="ghost" color="neutral" size={2} onPress={() => router.push('/messages/new')} />
          </Box>
        </Box>

        {/* Inline search */}
        {searching ? (
          <Box paddingHorizontal={4} paddingVertical={2} borderBottomWidth={1} borderColor="border">
            <TextField
              placeholder="Search conversations"
              value={query}
              onChangeText={setQuery}
              autoFocus
              autoCapitalize="none"
              accessibilityLabel="Search conversations"
            />
          </Box>
        ) : null}

        <FlatList removeClippedSubviews={false}
          data={items}
          keyExtractor={(c) => c.id}
          contentContainerStyle={items.length === 0 ? { flexGrow: 1 } : undefined}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.accent} />}
          renderItem={({ item }) => {
            const unread = item.unreadCount > 0;
            return (
              <Pressable onPress={() => openThread(item)} accessibilityRole="button" accessibilityLabel={`Open chat with ${item.title}`}>
                <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={4} paddingVertical={3} borderBottomWidth={1} borderColor="border">
                  <Pressable
                    onPress={() => openPeer(item)}
                    accessibilityRole="button"
                    accessibilityLabel={item.peerUsername ? `View ${item.title}'s profile` : item.title}
                  >
                    <CircleAvatar size={52} name={item.title} uri={item.avatarUrl ?? undefined} online={item.online} />
                  </Pressable>
                  <Box flex={1} gap={1}>
                    <Box flexDirection="row" alignItems="center" gap={2}>
                      <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{item.title}</Text>
                      <Text variant="caption" color={unread ? 'accent' : 'textMuted'}>{item.timeLabel}</Text>
                    </Box>
                    <Box flexDirection="row" alignItems="center" gap={2}>
                      <Text variant="body" color={unread ? 'text' : 'textMuted'} numberOfLines={1} style={{ flex: 1, fontSize: 14 }}>
                        {item.isMuted ? '🔕 ' : ''}{item.subtitle}
                      </Text>
                      {unread ? (
                        <Box minWidth={20} height={20} borderRadius="full" backgroundColor="accent" alignItems="center" justifyContent="center" paddingHorizontal={1.5}>
                          <Text variant="caption" color="onAccent">{item.unreadCount > 99 ? '99+' : item.unreadCount}</Text>
                        </Box>
                      ) : null}
                    </Box>
                  </Box>
                </Box>
              </Pressable>
            );
          }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            loading ? (
              <Box flex={1} alignItems="center" justifyContent="center" paddingVertical={10}>
                <ActivityIndicator color={theme.colors.accent} />
              </Box>
            ) : error ? (
              <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
                <Icon name="eyeOff" size="lg" color="textMuted" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{error}</Text>
                <Pressable onPress={load} accessibilityRole="button" accessibilityLabel="Try again">
                  <Text variant="label" color="accent">Try again</Text>
                </Pressable>
              </Box>
            ) : query.trim() ? (
              <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
                <Icon name="search" size="lg" color="textSubtle" />
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>No conversations match “{query.trim()}”.</Text>
              </Box>
            ) : (
              <Box flex={1} alignItems="center" justifyContent="center" gap={2} padding={6}>
                <Icon name="comment" size="lg" color="textSubtle" />
                <Text variant="title" style={{ textAlign: 'center' }}>No messages yet</Text>
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>Start a conversation from someone&apos;s profile or the compose button.</Text>
              </Box>
            )
          }
        />
      </SafeAreaView>
    </Box>
  );
}
