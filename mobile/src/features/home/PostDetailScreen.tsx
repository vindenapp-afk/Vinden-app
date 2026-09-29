import { Image, Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, Avatar, IconButton, Icon } from '@hatch/ui'
import { QueryBoundary, DefaultErrorState } from '../../components/QueryBoundary'
import { useAuth } from '../../state/AuthProvider'
import { usePost, usePostActions } from '../../services/engagement.hooks'

/**
 * Port of frontend/src/features/home/PostDetailScreen.jsx — simplified for
 * M1: a plain like toggle instead of the web's 6-reaction ReactionPicker, and
 * "more" is a single mute/delete action instead of the full PostOptionsMenu
 * (both are straightforward follow-ups once ported).
 */
function PostDetail({ id }: { id: string }) {
  const { user } = useAuth()
  const { data: post } = usePost(id)
  const actions = usePostActions(id)
  const isOwn = !!user && post.authorId === user.id

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={4} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <IconButton
          name="more"
          accessibilityLabel="More options"
          variant="ghost"
          color="neutral"
          onPress={() => {
            if (isOwn) actions.remove.mutate(undefined, { onSuccess: () => router.replace('/(tabs)/home') })
            else actions.mute.mutate(undefined, { onSuccess: () => router.back() })
          }}
        />
      </Box>

      <Box paddingHorizontal={4} gap={3}>
        <Box flexDirection="row" alignItems="center" gap={3}>
          <Avatar uri={post.avatarUrl ?? undefined} name={post.name} size="lg" />
          <Box>
            <Text variant="bodyStrong">{post.name}</Text>
            <Text variant="caption" color="textMuted">{[post.role, post.time].filter(Boolean).join(' · ')}</Text>
          </Box>
        </Box>

        {post.title ? <Text variant="title">{post.title}</Text> : null}
        {post.text ? <Text variant="body">{post.text}</Text> : null}

        {post.image ? (
          <Image source={{ uri: post.image }} style={{ width: '100%', height: 260, borderRadius: 12 }} />
        ) : null}

        <Box flexDirection="row" alignItems="center" justifyContent="space-between" marginTop={2}>
          <Box flexDirection="row" alignItems="center" gap={6}>
            <Pressable
              onPress={() => actions.react.mutate(post.reaction ? null : 'like')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <Icon name="heart" size="md" color={post.reaction ? 'danger' : 'textMuted'} />
              <Text variant="body" color="textMuted">{post.likes}</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push(`/posts/${id}/comments`)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <Icon name="comment" size="md" color="textMuted" />
              <Text variant="body" color="textMuted">{post.comments}</Text>
            </Pressable>
          </Box>
          <Pressable
            onPress={() => actions.toggleRepost.mutate()}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
          >
            <Text variant="body" color="textMuted">{post.reposts}</Text>
            <Icon name="share" size="md" color={post.isReposted ? 'accent' : 'textMuted'} />
          </Pressable>
        </Box>
      </Box>
    </ScrollView>
  )
}

export default function PostDetailScreen({ id }: { id: string }) {
  return (
    <Box flex={1} backgroundColor="bg">
      <QueryBoundary
        key={id}
        fallback={(err, retry) => (
          <Box flex={1} alignItems="center" justifyContent="center" gap={3}>
            <DefaultErrorState error={err} onRetry={retry} />
          </Box>
        )}
      >
        <PostDetail id={id} />
      </QueryBoundary>
    </Box>
  )
}
