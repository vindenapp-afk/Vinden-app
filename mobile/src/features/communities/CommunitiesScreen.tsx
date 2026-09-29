import { useMemo, useState } from 'react'
import { Pressable } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, Button, Icon } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useMyCommunities, useRecommendedCommunities, useToggleMembership } from '../../services/communities.hooks'

function CommunityRow({ community, joined, onToggleJoin, onOpen }: { community: any; joined: boolean; onToggleJoin: () => void; onOpen: () => void }) {
  return (
    <Pressable onPress={onOpen}>
      <Box flexDirection="row" alignItems="center" gap={3} paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.06)' }}>
        <Box width={48} height={48} borderRadius={3} style={{ backgroundColor: community.coverColor }} />
        <Box flex={1}>
          <Text variant="bodyStrong" numberOfLines={1}>{community.name}</Text>
          <Text variant="caption" color="textMuted" numberOfLines={1}>{community.description}</Text>
          <Text variant="caption" color="textMuted">{community.memberCountLabel}</Text>
        </Box>
        <Button size={1} variant={joined ? 'soft' : 'solid'} color="accent" onPress={onToggleJoin}>
          {joined ? 'Joined' : 'Join'}
        </Button>
      </Box>
    </Pressable>
  )
}

function CommunitiesView() {
  const insets = useSafeAreaInsets()
  const [tab, setTab] = useState<'joined' | 'discover'>('joined')
  const [query, setQuery] = useState('')
  const { data: mine } = useMyCommunities()
  const { data: recommended } = useRecommendedCommunities()
  const toggle = useToggleMembership()

  const joinedIds = useMemo(() => new Set(mine.map((c: any) => c.id)), [mine])
  const notJoined = useMemo(() => recommended.filter((c: any) => !joinedIds.has(c.id)), [recommended, joinedIds])

  const filtered = useMemo(() => {
    const base = tab === 'joined' ? mine : notJoined
    if (!query.trim()) return base
    return base.filter((c: any) => c.name.toLowerCase().includes(query.toLowerCase()))
  }, [tab, mine, notJoined, query])

  return (
    <Box flex={1} paddingHorizontal={5} style={{ paddingTop: insets.top + 8 }}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" marginBottom={4}>
        <Box flexDirection="row" gap={5}>
          {(['joined', 'discover'] as const).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)}>
              <Box flexDirection="row" alignItems="center" gap={2} paddingBottom={2} borderBottomWidth={2} style={{ borderColor: tab === t ? '#2977ff' : 'transparent' }}>
                <Icon name={t === 'joined' ? 'user' : 'search'} size="sm" color={tab === t ? 'accent' : 'textMuted'} />
                <Text variant="bodyStrong" color={tab === t ? 'accentText' : 'textMuted'}>{t === 'joined' ? 'Joined' : 'Discover'}</Text>
              </Box>
            </Pressable>
          ))}
        </Box>
        <Button size={2} onPress={() => router.push('/community/new')}>New</Button>
      </Box>

      <Box marginBottom={3}>
        <TextField size={2} placeholder="Search communities" value={query} onChangeText={setQuery} />
      </Box>

      {filtered.length === 0 ? (
        <Box alignItems="center" paddingVertical={9} gap={2}>
          <Icon name="user" size="lg" color="textSubtle" />
          <Text variant="bodyStrong">{tab === 'joined' ? 'No communities yet' : 'Nothing to discover right now'}</Text>
          {tab === 'joined' ? (
            <>
              <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
                Join a community to see it here and get updates from people who share your interests.
              </Text>
              <Button size={2} onPress={() => setTab('discover')}>Discover communities</Button>
            </>
          ) : null}
        </Box>
      ) : (
        <Box>
          {filtered.map((c: any) => (
            <CommunityRow
              key={c.id}
              community={c}
              joined={joinedIds.has(c.id)}
              onToggleJoin={() => toggle.mutate({ id: c.id, joined: joinedIds.has(c.id) })}
              onOpen={() => router.push(`/community/${c.id}`)}
            />
          ))}
        </Box>
      )}
    </Box>
  )
}

// Port of frontend/src/features/communities/CommunitiesScreen.jsx —
// drops the web's "more to discover" suggestion strip (pure polish).
export default function CommunitiesScreen() {
  return (
    <Box flex={1} backgroundColor="bg">
      <QueryBoundary>
        <CommunitiesView />
      </QueryBoundary>
    </Box>
  )
}
