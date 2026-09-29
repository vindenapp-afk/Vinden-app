import { useMemo, useState } from 'react'
import { FlatList, Pressable } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, Button, Avatar, Badge } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useCommunity, useCommunityMembers } from '../../services/communities.hooks'

function MembersView({ id }: { id: string }) {
  const { data: community } = useCommunity(id)
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useCommunityMembers(id)
  const [query, setQuery] = useState('')

  const members = useMemo(() => {
    if (!query.trim()) return data.members
    const q = query.toLowerCase()
    return data.members.filter((m: any) => m.name.toLowerCase().includes(q))
  }, [data.members, query])

  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="bodyStrong" numberOfLines={1} style={{ maxWidth: 220 }}>{community.name} · Members</Text>
        <Box width={32} />
      </Box>

      <Box paddingHorizontal={5} paddingBottom={3}>
        <TextField size={2} placeholder="Search members" value={query} onChangeText={setQuery} />
      </Box>

      <Text variant="caption" color="textMuted" style={{ paddingHorizontal: 20, paddingBottom: 8, letterSpacing: 0.4, textTransform: 'uppercase' }}>
        {community.memberCountLabel}
      </Text>

      <FlatList
        data={members}
        keyExtractor={(m: any) => m.id ?? m.name}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20 }}
        ListEmptyComponent={<Text variant="body" color="textMuted">No members match &quot;{query}&quot;.</Text>}
        renderItem={({ item: m }) => (
          <Pressable disabled={!m.username} onPress={() => m.username && router.push(`/profile/${m.username}`)}>
            <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={3} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.06)' }}>
              <Box flexDirection="row" alignItems="center" gap={3} flex={1}>
                <Avatar uri={m.avatarUrl ?? undefined} name={m.name} size="md" />
                <Box flex={1}>
                  <Text variant="bodyStrong" numberOfLines={1}>{m.name}</Text>
                  <Text variant="caption" color="textMuted" numberOfLines={1}>{m.headline || m.roleLabel}</Text>
                </Box>
              </Box>
              {m.role !== 'member' ? (
                <Badge color={m.role === 'admin' ? 'warning' : 'accent'}>{m.roleLabel}</Badge>
              ) : null}
            </Box>
          </Pressable>
        )}
        ListFooterComponent={
          hasNextPage ? (
            <Box alignItems="center" paddingVertical={4}>
              <Button size={2} variant="soft" color="neutral" disabled={isFetchingNextPage} onPress={() => fetchNextPage()}>
                {isFetchingNextPage ? 'Loading…' : 'Load more'}
              </Button>
            </Box>
          ) : null
        }
      />
    </Box>
  )
}

// Port of frontend/src/features/communities/CommunityMembersScreen.jsx.
export default function CommunityMembersScreen({ id }: { id: string }) {
  return (
    <QueryBoundary key={id}>
      <MembersView id={id} />
    </QueryBoundary>
  )
}
