import { useState } from 'react'
import { FlatList, Pressable, RefreshControl } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Avatar, PostCard } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useAuth } from '../../state/AuthProvider'
import {
  useHomeFeed,
  useReactMutation,
  useDeletePostMutation,
  useToggleSaveMutation,
  useSharePostMutation,
  useMuteAuthorMutation,
} from '../../services/feed.hooks'
import type { FeedCard } from '../../services/feed'
import { useTotalUnreadMessages } from '../../services/messages.hooks'
import { useNotificationCount } from '../../services/notifications.hooks'
import { useSocketEvent } from '../../realtime/SocketProvider'

function NavBadge({ count, ...props }: { count: number; name: any; accessibilityLabel: string; onPress: () => void }) {
  return (
    <Box>
      <IconButton variant="ghost" color="neutral" {...props} />
      {count > 0 ? (
        <Box
          style={{ position: 'absolute', top: 0, right: 0 }}
          minWidth={15}
          height={15}
          paddingHorizontal={1}
          borderRadius="full"
          backgroundColor="danger"
          alignItems="center"
          justifyContent="center"
        >
          <Text style={{ color: 'white', fontSize: 9, fontWeight: '700' }}>{count > 9 ? '9+' : count}</Text>
        </Box>
      ) : null}
    </Box>
  )
}

/**
 * Port of frontend/src/features/home/HomeFeedScreen.jsx — simplified for M1:
 * no filter bar / unread badges (those need M7's messages/notifications
 * hooks) and the "Add New" menu is just the one composer option that exists
 * so far, instead of the web's 6-option sheet (work/blog/podcast/event/
 * product composers are later milestones).
 */
function FeedList() {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage, refetch, isRefetching } = useHomeFeed()
  const reactMutation = useReactMutation()
  const deleteMutation = useDeletePostMutation()
  const saveMutation = useToggleSaveMutation()
  const shareMutation = useSharePostMutation()
  const muteMutation = useMuteAuthorMutation()

  if (data.isEmpty) {
    return (
      <Box flex={1} alignItems="center" justifyContent="center" gap={2} paddingVertical={9}>
        <Text variant="body" color="textMuted">No posts yet.</Text>
        <Text variant="caption" color="textMuted">Follow people or join communities to see posts.</Text>
      </Box>
    )
  }

  return (
    <FlatList<FeedCard>
      data={data.cards}
      keyExtractor={(item) => item.id}
      contentContainerStyle={{ gap: 12, paddingBottom: 24 }}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => refetch()} />}
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (hasNextPage && !isFetchingNextPage) fetchNextPage()
      }}
      renderItem={({ item }) => (
        <PostCard
          author={{ name: item.name, avatarUri: item.avatarUrl ?? undefined }}
          timeAgo={item.time}
          body={item.text}
          imageUri={item.image ?? undefined}
          likes={item.likes}
          comments={item.comments}
          onLike={() => reactMutation.mutate({ postId: item.id, reactionType: item.reaction ? null : 'like' })}
          onComment={() => router.push(`/posts/${item.id}/comments`)}
          onShare={() => shareMutation.mutate({ postId: item.id })}
          onMore={() => {
            // TODO(M1 follow-up): port PostOptionsMenu (save/mute/report/delete
            // action sheet) — wired here as delete-or-save until then.
            if (item.authorId) saveMutation.mutate({ postId: item.id })
          }}
        />
      )}
    />
  )
}

export default function HomeFeedScreen() {
  const { user } = useAuth()
  const unreadMessages = useTotalUnreadMessages(useSocketEvent)
  const unreadNotifications = useNotificationCount(useSocketEvent)

  return (
    <Box flex={1} backgroundColor="bg" paddingHorizontal={5} paddingTop={2}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" marginBottom={4}>
        <Pressable onPress={() => router.push('/profile')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Avatar uri={user?.avatarUrl ?? undefined} name={user?.firstName} size="sm" />
          <Text variant="heading">Hi, {user?.firstName || 'there'}</Text>
        </Pressable>
        <Box flexDirection="row" gap={2}>
          <NavBadge name="mail" accessibilityLabel="Messages" count={unreadMessages} onPress={() => router.push('/messages')} />
          <NavBadge name="bell" accessibilityLabel="Notifications" count={unreadNotifications} onPress={() => router.push('/notifications')} />
          <IconButton name="plus" accessibilityLabel="New post" variant="ghost" color="neutral" onPress={() => router.push('/posts/new')} />
        </Box>
      </Box>

      <QueryBoundary>
        <FeedList />
      </QueryBoundary>
    </Box>
  )
}
