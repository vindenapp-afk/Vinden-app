/**
 * FeedScreen — reference example for the dev team.
 * Shows how to build a real screen from @hatch/ui: only components + tokens,
 * zero raw values, loading + empty states handled. Copy this pattern.
 */
import React from 'react';
import { FlatList, SafeAreaView } from 'react-native';
import {
  Box, Text, Button, FeedHeader, PostCard,
  type PostCardProps,
} from '@hatch/ui';

type Post = PostCardProps & { id: string };

export type FeedScreenProps = {
  user: { name: string; avatarUri?: string };
  posts: Post[];
  loading?: boolean;
  onCompose?: () => void;
  onRefresh?: () => void;
};

export function FeedScreen({ user, posts, loading, onCompose, onRefresh }: FeedScreenProps) {
  return (
    <Box flex={1} backgroundColor="bg">
      <SafeAreaView style={{ flex: 1 }}>
        <FeedHeader user={user} onCompose={onCompose} />

        {loading ? (
          <Box padding={4} gap={4}>
            <PostCard loading author={{ name: '' }} timeAgo="" body="" />
            <PostCard loading author={{ name: '' }} timeAgo="" body="" />
          </Box>
        ) : posts.length === 0 ? (
          <Box flex={1} alignItems="center" justifyContent="center" padding={6} gap={4}>
            <Text variant="title">No posts yet</Text>
            <Text variant="body" color="textMuted">Be the first to share something.</Text>
            <Button onPress={onCompose}>Create a post</Button>
          </Box>
        ) : (
          <FlatList removeClippedSubviews={false}
            data={posts}
            keyExtractor={(p) => p.id}
            renderItem={({ item }) => <PostCard {...item} />}
            contentContainerStyle={{ padding: 16, gap: 16 }}
            onRefresh={onRefresh}
            refreshing={false}
          />
        )}
      </SafeAreaView>
    </Box>
  );
}

export default FeedScreen;
