import { useMemo, useState } from 'react'
import { ImageBackground, Pressable } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, Button, Icon } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useMyCommunities, useRecommendedCommunities, useToggleMembership } from '../../services/communities.hooks'

/**
 * Port of the Figma "Communities" list (Communities/Communities/*.png) — full
 * cover-photo cards instead of the previous small-thumbnail rows. Tags,
 * social-proof avatars ("Join Alicia, Marcus and 2K more") and the live/
 * online member count are all in the design but not in mapListItem's real
 * data (its own comments say so: tags is always [], socialProof is always
 * null, there's no online-count field at all) — dropped rather than faked.
 * The circular badge substitutes the community's initial for the missing
 * icon-glyph field, same as Avatar's own fallback for a missing photo.
 */
function CommunityCard({ community, joined, onToggleJoin, onOpen }: { community: any; joined: boolean; onToggleJoin: () => void; onOpen: () => void }) {
  return (
    <Pressable onPress={onOpen}>
      <Box borderWidth={1} borderRadius={4} marginBottom={4} overflow="hidden" style={{ borderColor: community.coverColor }}>
        <ImageBackground
          source={community.coverUrl ? { uri: community.coverUrl } : undefined}
          style={{ height: 110, backgroundColor: community.coverUrl ? undefined : community.coverColor }}
        />
        <Box paddingHorizontal={4} paddingBottom={4} style={{ marginTop: -28 }}>
          <Box
            width={56}
            height={56}
            borderRadius="full"
            borderWidth={3}
            alignItems="center"
            justifyContent="center"
            style={{ backgroundColor: community.coverColor, borderColor: 'white' }}
          >
            <Text style={{ color: 'white', fontSize: 20, fontWeight: '700' }}>{(community.name || '?').charAt(0).toUpperCase()}</Text>
          </Box>

          <Box marginTop={3} gap={1}>
            <Text variant="title">{community.name}</Text>
            <Text variant="body" color="textMuted" numberOfLines={2}>{community.description}</Text>
            <Box flexDirection="row" alignItems="center" gap={1} marginTop={1}>
              <Icon name="user" size="sm" color="textMuted" />
              <Text variant="caption" color="textMuted">{community.memberCountLabel}</Text>
            </Box>
          </Box>

          {!joined ? (
            <Pressable onPress={onToggleJoin}>
              <Box marginTop={3} borderRadius="full" alignItems="center" justifyContent="center" minHeight={44} style={{ backgroundColor: community.coverColor }}>
                <Text variant="bodyStrong" style={{ color: 'white' }}>Join Community</Text>
              </Box>
            </Pressable>
          ) : null}
        </Box>
      </Box>
    </Pressable>
  )
}

function CommunitiesView() {
  const insets = useSafeAreaInsets()
  const [tab, setTab] = useState<'joined' | 'discover'>('joined')
  const [searchOpen, setSearchOpen] = useState(false)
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
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" marginBottom={3}>
        <Box flexDirection="row" gap={5}>
          {(['joined', 'discover'] as const).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)}>
              <Box paddingBottom={2} borderBottomWidth={2} style={{ borderColor: tab === t ? '#2977ff' : 'transparent' }}>
                <Text variant="bodyStrong" color={tab === t ? 'accentText' : 'textMuted'}>{t === 'joined' ? 'Joined' : 'Discover'}</Text>
              </Box>
            </Pressable>
          ))}
        </Box>
        <Box flexDirection="row" alignItems="center" gap={2}>
          <IconButton name="search" accessibilityLabel="Search communities" variant="ghost" color="neutral" onPress={() => setSearchOpen((s) => !s)} />
          <Pressable onPress={() => router.push('/community/new')}>
            <Box flexDirection="row" alignItems="center" gap={1} borderRadius="full" paddingHorizontal={4} paddingVertical={2} backgroundColor="accent">
              <Icon name="plus" size="sm" tint="white" />
              <Text variant="bodyStrong" style={{ color: 'white' }}>New</Text>
            </Box>
          </Pressable>
        </Box>
      </Box>

      {searchOpen ? (
        <Box marginBottom={3}>
          <TextField size={2} placeholder="Search communities" value={query} onChangeText={setQuery} autoFocus />
        </Box>
      ) : null}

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
            <CommunityCard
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
