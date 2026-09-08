/**
 * Post Detail — "Full View". Figma 4608:25499 (frame "Post" 4608:25177).
 * A top bar (back + more) over the full post: same Post component as the feed, rendered in
 * detail mode (body not truncated, no divider), scrollable. The comment action opens Comments.
 * Data is the live post (GET /posts/:id).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shopify/restyle';
import { Box, Text, Icon, IconButton } from '@hatch/ui';
import type { Theme } from '@hatch/ui';
import { HomePostCard, type HomePost } from '@/components/home/HomePostCard';
import { useApiClient } from '@/lib/api';
import { mapFeedItem, type FeedItem } from '@/lib/feed';
import { useEngagement, type ApiReaction } from '@/lib/engagement';
import { useConnections } from '@/lib/connections';

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme<Theme>();
  const { get } = useApiClient();
  const { react, unreact, toggleRepost } = useEngagement();
  const { connect } = useConnections();
  const [post, setPost] = useState<HomePost | null>(null);
  const [loading, setLoading] = useState(true);

  const onReact = (reaction: string | null) => {
    if (!post) return;
    const p = reaction ? react(post.id, reaction as ApiReaction) : unreact(post.id);
    p.catch((e: any) => Alert.alert('Could not react', e?.message ?? 'Please try again.'));
  };
  const onRepost = () => {
    if (!post) return;
    toggleRepost(post.id).catch((e: any) =>
      Alert.alert('Could not repost', e?.message ?? 'Please try again.'),
    );
  };
  // Returns the promise so the card reverts its optimistic check on failure.
  const onFollow = () => {
    if (!post?.authorId) return Promise.resolve();
    return connect(post.authorId).catch((e: any) => {
      Alert.alert('Could not connect', e?.message ?? 'Please try again.');
      throw e;
    });
  };

  const load = useCallback(async () => {
    try {
      const item: FeedItem = await get(`/posts/${String(id)}`);
      setPost(mapFeedItem(item));
    } catch {
      setPost(null);
    } finally {
      setLoading(false);
    }
  }, [get, id]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* Top bar */}
        <Box
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          paddingHorizontal={2}
          paddingVertical={1}
          borderBottomWidth={1}
          borderColor="border"
        >
          <IconButton
            name="chevronLeft"
            accessibilityLabel="Back"
            variant="ghost"
            color="neutral"
            size={2}
            onPress={() => router.back()}
          />
          <IconButton
            name="more"
            accessibilityLabel="More options"
            variant="ghost"
            color="neutral"
            size={2}
            onPress={() =>
              router.push({ pathname: '/post-options', params: { id: String(id) } })
            }
          />
        </Box>

        {loading ? (
          <Box flex={1} alignItems="center" justifyContent="center">
            <ActivityIndicator color={theme.colors.accent} />
          </Box>
        ) : post ? (
          <ScrollView showsVerticalScrollIndicator={false}>
            <HomePostCard
              post={post}
              detail
              onReact={onReact}
              onComment={() =>
                router.push({ pathname: '/post/[id]/comments', params: { id: post.id } })
              }
              onRepost={onRepost}
              onFollow={onFollow}
              onMore={() => router.push({ pathname: '/post-options', params: { id: post.id } })}
            />
          </ScrollView>
        ) : (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3} padding={6}>
            <Icon name="eyeOff" size="lg" color="textMuted" />
            <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
              This post is no longer available.
            </Text>
          </Box>
        )}
      </SafeAreaView>
    </Box>
  );
}
