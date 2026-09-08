/**
 * Home / Feed tab. Figma 3901:3060 ("Home").
 * HomeHeader (greeting + actions) + a feed tab row + a FlatList of HomePostCard.
 * Data is the live home feed (GET /feed/home), refetched whenever the tab regains
 * focus — so a post created in /compose shows up on return. Pull-to-refresh too.
 * The bottom nav is the Expo tab bar (app/(tabs)/_layout.tsx), not the Figma custom bar.
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useUser } from '@clerk/clerk-expo';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Button, Icon } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { HomeHeader } from '@/components/home/HomeHeader';
import { HomePostCard, type HomePost } from '@/components/home/HomePostCard';
import { useApiClient } from '@/lib/api';
import { mapFeedItem, type HomeFeedResponse } from '@/lib/feed';
import { useEngagement, type ApiReaction } from '@/lib/engagement';
import { useConnections } from '@/lib/connections';
import { useMessages } from '@/lib/messages';
import { useSocketEvent } from '@/lib/socket';

export default function HomeScreen() {
  const theme = useTheme<Theme>();
  const { get } = useApiClient();
  const { react, unreact, toggleRepost } = useEngagement();
  const { connect } = useConnections();
  const { unreadCounts } = useMessages();
  const { user } = useUser();
  const displayName = user?.firstName || user?.username || 'there';

  const onReact = useCallback(
    (postId: string) => (reaction: string | null) => {
      const p = reaction ? react(postId, reaction as ApiReaction) : unreact(postId);
      p.catch((e: any) => Alert.alert('Could not react', e?.message ?? 'Please try again.'));
    },
    [react, unreact],
  );
  const onRepost = useCallback(
    (postId: string) => {
      toggleRepost(postId).catch((e: any) =>
        Alert.alert('Could not repost', e?.message ?? 'Please try again.'),
      );
    },
    [toggleRepost],
  );
  const [posts, setPosts] = useState<HomePost[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const soon = useCallback((what: string) => Alert.alert(what, 'Coming soon.'), []);

  // Returns the promise so the card can revert its optimistic state on failure.
  // On success every card by that author flips to 'pending' — an author can
  // appear several times in one page, and a second request is a 409.
  const onFollow = useCallback(
    (authorId?: string) => {
      if (!authorId) return Promise.resolve();
      return connect(authorId)
        .then((res) => {
          setPosts((prev) =>
            prev.map((p) =>
              p.authorId === authorId ? { ...p, connectionState: 'pending' as const } : p,
            ),
          );
          return res;
        })
        .catch((e: any) => {
          Alert.alert('Could not connect', e?.message ?? 'Please try again.');
          throw e;
        });
    },
    [connect],
  );

  const load = useCallback(async () => {
    try {
      setError(null);
      const res: HomeFeedResponse = await get('/feed/home');
      setPosts(res.items.map(mapFeedItem));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load your feed.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
    // Badge the header's messages icon. Non-fatal: a failure just leaves it bare.
    unreadCounts()
      .then((u) => setUnread(u.total ?? 0))
      .catch(() => {});
  }, [get, unreadCounts]);

  // Refetch on focus — covers first mount and returning from /compose.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Live unread badge from WebSocket.
  useSocketEvent('UNREAD_COUNTS', useCallback((data: any) => {
    if (typeof data?.total === 'number') setUnread(data.total);
  }, []));
  useSocketEvent('MESSAGE_NEW', useCallback(() => {
    unreadCounts().then((u) => setUnread(u.total ?? 0)).catch(() => {});
  }, [unreadCounts]));

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <HomeHeader
          name={displayName}
          unreadMessages={unread}
          onAvatarPress={() => router.navigate('/two')}
          onSearch={() => router.push('/search')}
          onNotifications={() => router.push('/notifications')}
          onMessages={() => router.push('/messages')}
        />

        {/* Feed filter row (Figma 4038:12262): active "All" filter + "Add New" */}
        <Box
          flexDirection="row"
          alignItems="flex-end"
          justifyContent="space-between"
          paddingHorizontal={4}
          borderBottomWidth={1}
          borderColor="border"
        >
          <Pressable
            onPress={() => soon('Filter feed')}
            accessibilityRole="button"
            accessibilityLabel="Feed filter: All"
          >
            <Box
              flexDirection="row"
              alignItems="center"
              gap={1}
              paddingVertical={3}
              borderBottomWidth={1}
              borderColor="accent"
            >
              <Icon name="menu" size="md" color="accent" />
              <Text variant="label" color="accent">
                All
              </Text>
              <Icon name="chevronDown" size="md" color="accent" />
            </Box>
          </Pressable>
          <Box paddingVertical={2}>
            <Button
              variant="solid"
              color="accent"
              size={1}
              leading={<Icon name="plus" size="sm" color="onAccent" />}
              onPress={() => router.push('/create')}
            >
              Add New
            </Button>
          </Box>
        </Box>

        <FlatList removeClippedSubviews={false}
          data={posts}
          keyExtractor={(p) => p.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.accent}
            />
          }
          renderItem={({ item }) => (
            <HomePostCard
              post={item}
              onPress={() => router.push({ pathname: '/post/[id]', params: { id: item.id } })}
              onReact={onReact(item.id)}
              onComment={() => router.push({ pathname: '/post/[id]', params: { id: item.id } })}
              onRepost={() => onRepost(item.id)}
              onFollow={() => onFollow(item.authorId)}
              onMore={() => router.push({ pathname: '/post-options', params: { id: item.id } })}
            />
          )}
          ListEmptyComponent={
            loading ? (
              <Box padding={8} alignItems="center">
                <ActivityIndicator color={theme.colors.accent} />
              </Box>
            ) : error ? (
              <Box padding={8} alignItems="center" gap={3}>
                <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
                  {error}
                </Text>
                <Button variant="soft" color="accent" size={1} onPress={load}>
                  Retry
                </Button>
              </Box>
            ) : (
              <Box padding={8} alignItems="center" gap={2}>
                <Text variant="bodyStrong">No posts yet</Text>
                <Text variant="caption" color="textMuted" style={{ textAlign: 'center' }}>
                  Tap “Add New” to share something with your network.
                </Text>
              </Box>
            )
          }
          showsVerticalScrollIndicator={false}
        />
      </SafeAreaView>
    </Box>
  );
}
