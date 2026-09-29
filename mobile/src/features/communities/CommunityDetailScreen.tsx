import { Alert, Pressable, ScrollView } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Button, Tag, PostCard, Icon } from '@hatch/ui'
import { QueryBoundary, DefaultErrorState } from '../../components/QueryBoundary'
import { useAuth } from '../../state/AuthProvider'
import { useCommunity, useCommunityFeed, useCommunityActions } from '../../services/communities.hooks'
import { useCommunityEvents } from '../../services/events.hooks'
import { useState } from 'react'

const WHO_CAN_POST_LABEL: Record<string, string> = {
  everyone: 'Everyone can post',
  approved: 'Approved members can post',
  admins: 'Only admins can post',
}

function FeedTab({ id }: { id: string }) {
  const { data } = useCommunityFeed(id)
  if (data.isEmpty || data.cards.length === 0) {
    return <Box alignItems="center" paddingVertical={9}><Text variant="body" color="textMuted">No posts yet in this community.</Text></Box>
  }
  return (
    <Box gap={3} paddingTop={2} paddingBottom={4}>
      {data.cards.map((card) => (
        <PostCard
          key={card.id}
          author={{ name: card.name, avatarUri: card.avatarUrl ?? undefined }}
          timeAgo={card.time}
          body={card.text}
          imageUri={card.image ?? undefined}
          likes={card.likes}
          comments={card.comments}
          onComment={() => router.push(`/posts/${card.id}/comments`)}
        />
      ))}
    </Box>
  )
}

function EventsTab({ id, canHost }: { id: string; canHost: boolean }) {
  const { data } = useCommunityEvents(id)
  return (
    <Box gap={3} paddingTop={2} paddingBottom={4}>
      {canHost ? (
        <Button
          size={2}
          variant="soft"
          color="neutral"
          onPress={() => Alert.alert('Coming soon', 'Hosting an event isn\'t built on mobile yet — use the web app for now.')}
        >
          Host an event
        </Button>
      ) : null}
      {data.events.length === 0 ? (
        <Box alignItems="center" paddingVertical={9}>
          <Text variant="body" color="textMuted">No events from this community yet.</Text>
        </Box>
      ) : (
        data.events.map((e: any) => (
          <Pressable key={e.id} onPress={() => router.push(`/events/${e.id}`)}>
            <Box borderRadius={3} overflow="hidden">
              <Box height={80} style={{ backgroundColor: e.poster }} alignItems="flex-start" justifyContent="flex-end" padding={3}>
                <Text variant="bodyStrong" style={{ color: 'white' }}>{e.posterDateBadge} · {e.posterTimeBadge}</Text>
              </Box>
              <Box padding={3} backgroundColor="surface">
                <Text variant="bodyStrong" numberOfLines={1}>{e.title}</Text>
                <Text variant="caption" color="textMuted">{e.venue} · {e.attendeesLabel}</Text>
              </Box>
            </Box>
          </Pressable>
        ))
      )}
    </Box>
  )
}

function AboutTab({ community, isAdmin }: { community: any; isAdmin: boolean }) {
  return (
    <Box gap={5} paddingTop={2} paddingBottom={4}>
      <Box>
        <Text variant="title" style={{ marginBottom: 8 }}>About</Text>
        <Text variant="body" color="textMuted">{community.description || 'No description yet.'}</Text>
      </Box>

      <Box gap={2}>
        {community.category ? (
          <Box flexDirection="row" alignItems="center" justifyContent="space-between">
            <Text variant="body" color="textMuted">Category</Text>
            <Text variant="bodyStrong">{community.category}</Text>
          </Box>
        ) : null}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between">
          <Text variant="body" color="textMuted">Visibility</Text>
          <Text variant="bodyStrong" style={{ textTransform: 'capitalize' }}>{community.visibility}</Text>
        </Box>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between">
          <Text variant="body" color="textMuted">Posting access</Text>
          <Text variant="bodyStrong">{WHO_CAN_POST_LABEL[community.whoCanPost] || 'Everyone can post'}</Text>
        </Box>
      </Box>

      {isAdmin ? (
        <Box borderWidth={1} borderRadius={3} padding={4} style={{ borderColor: '#bce1ff', backgroundColor: '#e3f3ff' }}>
          <Text variant="bodyStrong" style={{ marginBottom: 4 }}>You manage this community</Text>
          <Text variant="caption" color="textMuted" style={{ marginBottom: 10 }}>
            Moderator tools (join requests, reports, roles, analytics) aren&apos;t ported to mobile yet — use the web app for now.
          </Text>
        </Box>
      ) : null}

      {community.guidelines.length > 0 ? (
        <Box>
          <Text variant="title" style={{ marginBottom: 8 }}>Community Guidelines</Text>
          <Box gap={2}>
            {community.guidelines.map((g: string, i: number) => (
              <Box key={i} flexDirection="row" gap={2}>
                <Text variant="body" color="textMuted">•</Text>
                <Text variant="body" color="textMuted" style={{ flex: 1 }}>{g}</Text>
              </Box>
            ))}
          </Box>
        </Box>
      ) : null}
    </Box>
  )
}

function CommunityView({ id }: { id: string }) {
  const { user } = useAuth()
  const { data: community } = useCommunity(id)
  const actions = useCommunityActions(id)
  const [tab, setTab] = useState<'Feed' | 'Events' | 'About'>('Feed')

  const isAdmin = community.myRole === 'admin' || community.createdBy === user?.id
  const joined = community.joined

  const confirmLeave = () => {
    Alert.alert('Leave Community', `Leave ${community.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => actions.leave.mutate(undefined, { onSuccess: () => router.replace('/(tabs)/community' as any) }) },
    ])
  }

  const confirmReport = () => {
    Alert.alert('Report an Issue', 'Report this community for review?', [
      { text: 'Cancel', style: 'cancel' },
      // TODO: port ReasonSheet's picker for a specific reason instead of this generic one.
      { text: 'Report', style: 'destructive', onPress: () => actions.report.mutate({ reason: 'Other' }) },
    ])
  }

  if (community.limited) {
    return (
      <Box flex={1} backgroundColor="bg" alignItems="center" paddingHorizontal={5} paddingTop={7} gap={4}>
        <Icon name="lock" size="lg" color="textSubtle" />
        <Text variant="heading" style={{ textAlign: 'center' }}>{community.name}</Text>
        <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>{community.description}</Text>
        <Text variant="caption" color="textMuted">{community.memberCountLabel}</Text>
        <Button size={4} disabled={community.joinRequestPending || actions.join.isPending} onPress={() => actions.join.mutate()}>
          {community.joinRequestPending ? 'Request pending' : 'Request to Join'}
        </Button>
        <Button variant="ghost" color="neutral" onPress={() => router.back()}>Back to Communities</Button>
      </Box>
    )
  }

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="bodyStrong" numberOfLines={1} style={{ maxWidth: 160 }}>{community.name}</Text>
        <Box flexDirection="row" gap={1}>
          {joined ? (
            <IconButton name="edit" accessibilityLabel="New post" variant="ghost" color="neutral" onPress={() => router.push(`/posts/new?community=${community.id}` as any)} />
          ) : null}
          <IconButton name="more" accessibilityLabel="More" variant="ghost" color="neutral" onPress={() => (joined && !isAdmin ? confirmLeave() : confirmReport())} />
        </Box>
      </Box>

      <Box height={120} style={{ backgroundColor: community.coverColor }} />

      <Box paddingHorizontal={5} paddingTop={4} gap={3}>
        <Box flexDirection="row" alignItems="center" gap={2}>
          <Text variant="heading">{community.name}</Text>
          {community.visibility === 'private' ? <Icon name="lock" size="sm" color="textMuted" /> : null}
        </Box>
        <Text variant="body" color="textMuted">{community.description}</Text>

        <Pressable onPress={() => router.push(`/community/${community.id}/members`)}>
          <Text variant="body" color="textMuted">{community.memberCountLabel}</Text>
        </Pressable>

        {community.tags.length > 0 ? (
          <Box flexDirection="row" flexWrap="wrap" gap={2}>
            {community.tags.map((t: string) => <Tag key={t}>{t}</Tag>)}
          </Box>
        ) : null}

        <Button
          size={4}
          variant={joined ? 'soft' : 'solid'}
          color="accent"
          disabled={actions.join.isPending || actions.leave.isPending || community.joinRequestPending}
          onPress={joined ? (isAdmin ? undefined : confirmLeave) : () => actions.join.mutate()}
        >
          {joined
            ? (isAdmin ? 'Joined · Admin' : 'Joined')
            : community.joinRequestPending
              ? 'Request pending'
              : community.visibility === 'private'
                ? 'Request to Join'
                : 'Join Community'}
        </Button>

        <Box flexDirection="row" gap={5} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
          {(['Feed', 'Events', 'About'] as const).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)}>
              <Box paddingBottom={2} borderBottomWidth={2} style={{ borderColor: tab === t ? '#2977ff' : 'transparent' }}>
                <Text variant="bodyStrong" color={tab === t ? 'accentText' : 'textMuted'}>{t}</Text>
              </Box>
            </Pressable>
          ))}
        </Box>

        {tab === 'Feed' ? (
          <QueryBoundary key={`feed-${id}`}>
            <FeedTab id={id} />
          </QueryBoundary>
        ) : tab === 'Events' ? (
          <QueryBoundary key={`events-${id}`}>
            <EventsTab id={id} canHost={joined && community.eventsEnabled} />
          </QueryBoundary>
        ) : (
          <AboutTab community={community} isAdmin={isAdmin} />
        )}
      </Box>
    </ScrollView>
  )
}

// Port of frontend/src/features/communities/CommunityDetailScreen.jsx.
// Events tab added once M4's events.hooks landed. Still drops the moderator
// panel entry point (ModeratorPanelScreen/RoleManagementScreen aren't ported);
// leave/report use a plain Alert instead of the web's ReasonSheet picker
// (single generic reason for report — TODO: real reason picker).
export default function CommunityDetailScreen({ id }: { id: string }) {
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
        <CommunityView id={id} />
      </QueryBoundary>
    </Box>
  )
}
