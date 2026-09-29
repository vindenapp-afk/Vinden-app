import { useMemo, useState } from 'react'
import { Alert, FlatList, Pressable, RefreshControl } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Box, Text, IconButton, Avatar, Icon } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useAuth } from '../../state/AuthProvider'
import {
  useHomeFeed,
  useReactMutation,
  useDeletePostMutation,
  useToggleSaveMutation,
  useToggleRepostMutation,
  useSharePostMutation,
  useReportPostMutation,
  useMuteAuthorMutation,
} from '../../services/feed.hooks'
import { useConnectionActions } from '../../services/connections.hooks'
import type { FeedCard } from '../../services/feed'
import { useTotalUnreadMessages } from '../../services/messages.hooks'
import { useNotificationCount } from '../../services/notifications.hooks'
import { useSocketEvent } from '../../realtime/SocketProvider'
import { FeedPostCard } from './FeedPostCard'
import { FeedFilterSheet, FEED_FILTERS, FILTER_POST_TYPES } from './FeedFilterSheet'

const REPORT_REASONS = ['Spam', 'Harassment', 'False information', 'Inappropriate content', 'Something else']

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
 * Port of frontend/src/features/home/HomeFeedScreen.jsx, restyled against the
 * real Figma export (Home/Home/*.png, Home/Reaction, Home/Connection,
 * Home/Post Options) — the previous version was a simplified M1 pass (no
 * filter bar, unread badges, or full reaction/connect/more-options support).
 * "Add New" still only offers the one composer that exists on mobile
 * (work/blog/podcast/event/product composers are later milestones); Search
 * is a visible-but-inert icon since search itself is M8 scope.
 */
function FeedList({ userId }: { userId?: string }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage, refetch, isRefetching } = useHomeFeed()
  const reactMutation = useReactMutation()
  const deleteMutation = useDeletePostMutation()
  const saveMutation = useToggleSaveMutation()
  const repostMutation = useToggleRepostMutation()
  const shareMutation = useSharePostMutation()
  const reportMutation = useReportPostMutation()
  const muteMutation = useMuteAuthorMutation()
  const { connect } = useConnectionActions()
  const [filter, setFilter] = useState<string | null>(null)
  const [filterOpen, setFilterOpen] = useState(false)

  const allowed = filter ? FILTER_POST_TYPES[filter] : null
  const cards = useMemo(
    () => (allowed ? data.cards.filter((c: FeedCard) => allowed.includes(c.postType)) : data.cards),
    [data.cards, allowed],
  )

  const openMoreMenu = (item: FeedCard) => {
    const options: { text: string; style?: 'destructive' | 'cancel'; onPress?: () => void }[] = [
      { text: 'Share', onPress: () => shareMutation.mutate({ postId: item.id }) },
      { text: item.isSaved ? 'Unsave' : 'Save', onPress: () => saveMutation.mutate({ postId: item.id }) },
    ]
    if (item.authorId && item.authorId !== userId) {
      options.push({ text: 'Mute', onPress: () => muteMutation.mutate({ postId: item.id }) })
      options.push({
        text: 'Report',
        style: 'destructive',
        onPress: () => {
          Alert.alert(
            'Report post',
            undefined,
            REPORT_REASONS.map((reason) => ({ text: reason, onPress: () => reportMutation.mutate({ postId: item.id, reason }) })),
          )
        },
      })
    }
    if (item.authorId === userId) {
      options.push({ text: 'Delete', style: 'destructive', onPress: () => deleteMutation.mutate({ postId: item.id }) })
    }
    options.push({ text: 'Cancel', style: 'cancel' })
    Alert.alert(item.name, undefined, options)
  }

  return (
    <>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} marginBottom={3}>
        <Pressable onPress={() => setFilterOpen(true)}>
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Text variant="bodyStrong" color="accentText">{filter ? FEED_FILTERS.find((f) => f.id === filter)?.label : 'All'}</Text>
            <Icon name="chevronDown" size="sm" color="accent" />
          </Box>
        </Pressable>
        <Pressable onPress={() => router.push('/posts/new')}>
          <Box flexDirection="row" alignItems="center" gap={1} borderRadius="full" paddingHorizontal={4} paddingVertical={2} backgroundColor="accent">
            <Icon name="plus" size="sm" tint="white" />
            <Text variant="bodyStrong" style={{ color: 'white' }}>Add New</Text>
          </Box>
        </Pressable>
      </Box>

      <FeedFilterSheet visible={filterOpen} active={filter} onSelect={setFilter} onClose={() => setFilterOpen(false)} />

      {data.isEmpty ? (
        <Box flex={1} alignItems="center" justifyContent="center" gap={2} paddingVertical={9}>
          <Text variant="body" color="textMuted">No posts yet.</Text>
          <Text variant="caption" color="textMuted">Follow people or join communities to see posts.</Text>
        </Box>
      ) : cards.length === 0 ? (
        <Box alignItems="center" paddingVertical={9}>
          <Text variant="body" color="textMuted">Nothing in this filter yet.</Text>
        </Box>
      ) : (
        <FlatList<FeedCard>
          data={cards}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 24 }}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => refetch()} />}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) fetchNextPage()
          }}
          renderItem={({ item }) => (
            <FeedPostCard
              card={item}
              currentUserId={userId}
              onReact={(reactionType) => reactMutation.mutate({ postId: item.id, reactionType })}
              onComment={() => router.push(`/posts/${item.id}/comments`)}
              onRepost={() => repostMutation.mutate({ postId: item.id })}
              onConnect={() => item.authorId && connect.mutate(item.authorId)}
              onMore={() => openMoreMenu(item)}
            />
          )}
        />
      )}
    </>
  )
}

export default function HomeFeedScreen() {
  const { user } = useAuth()
  const unreadMessages = useTotalUnreadMessages(useSocketEvent)
  const unreadNotifications = useNotificationCount(useSocketEvent)
  const insets = useSafeAreaInsets()

  return (
    <Box flex={1} backgroundColor="bg" style={{ paddingTop: insets.top + 8 }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} marginBottom={4}>
        <Pressable onPress={() => router.push('/profile')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Avatar uri={user?.avatarUrl ?? undefined} name={user?.firstName} size="sm" />
          <Text variant="heading">Hi, {user?.firstName || 'there'}</Text>
        </Pressable>
        <Box flexDirection="row" gap={2}>
          <IconButton
            name="search"
            accessibilityLabel="Search"
            variant="ghost"
            color="neutral"
            onPress={() => Alert.alert('Search', "Search isn't built on mobile yet — use the web app for now.")}
          />
          <NavBadge name="bell" accessibilityLabel="Notifications" count={unreadNotifications} onPress={() => router.push('/notifications')} />
          <NavBadge name="comment" accessibilityLabel="Messages" count={unreadMessages} onPress={() => router.push('/messages')} />
        </Box>
      </Box>

      <QueryBoundary>
        <FeedList userId={user?.id} />
      </QueryBoundary>
    </Box>
  )
}
