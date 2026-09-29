import { useMemo, useState } from 'react'
import { FlatList, Pressable } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, Avatar, Icon } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useConversations, useUnreadCounts } from '../../services/messages.hooks'
import { useSocketEvent } from '../../realtime/SocketProvider'

function ConversationRow({ convo }: { convo: any }) {
  const isGroup = convo.type === 'community' || convo.type === 'group'
  return (
    <Pressable onPress={() => router.push(`/messages/${convo.id}` as any)}>
      <Box flexDirection="row" alignItems="center" gap={3} paddingVertical={3}>
        <Avatar uri={convo.avatarUrl ?? undefined} name={isGroup ? convo.name : convo.name} size="md" />
        <Box flex={1} style={{ minWidth: 0 }}>
          <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={2}>
            <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{convo.name}</Text>
            <Text variant="caption" color="textMuted">{convo.time}</Text>
          </Box>
          <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={2}>
            <Text variant="body" color={convo.unread > 0 ? 'text' : 'textMuted'} numberOfLines={1} style={{ flex: 1 }}>
              {convo.lastMessage}
            </Text>
            <Box flexDirection="row" alignItems="center" gap={1}>
              {convo.muted ? <Icon name="bell" size="sm" color="textMuted" /> : null}
              {convo.unread > 0 ? (
                <Box minWidth={18} height={18} borderRadius="full" backgroundColor="accent" alignItems="center" justifyContent="center" paddingHorizontal={1}>
                  <Text variant="caption" style={{ color: 'white', fontWeight: '700' }}>{convo.unread}</Text>
                </Box>
              ) : null}
            </Box>
          </Box>
        </Box>
      </Box>
    </Pressable>
  )
}

function Inbox({ query }: { query: string }) {
  const { data } = useConversations(useSocketEvent)
  const { data: counts } = useUnreadCounts(useSocketEvent) as { data: any }

  const rows = useMemo(() => {
    const byId = counts?.byConversation ?? {}
    const merged = data.conversations.map((c: any) => ({ ...c, unread: byId[c.id] ?? c.unread }))
    const q = query.trim().toLowerCase()
    return q ? merged.filter((c: any) => c.name.toLowerCase().includes(q)) : merged
  }, [data.conversations, counts, query])

  if (rows.length === 0) {
    return (
      <Box alignItems="center" paddingVertical={9}>
        <Text variant="body" color="textMuted">{query.trim() ? 'No conversations found.' : 'No conversations yet.'}</Text>
      </Box>
    )
  }
  return (
    <FlatList
      data={rows}
      keyExtractor={(c: any) => c.id}
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
      renderItem={({ item }) => <ConversationRow convo={item} />}
    />
  )
}

export default function MessagesScreen() {
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')

  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Messages</Text>
        <IconButton
          name={searching ? 'close' : 'search'}
          accessibilityLabel="Search"
          variant="ghost"
          color="neutral"
          onPress={() => setSearching((s) => !s)}
        />
      </Box>

      {searching ? (
        <Box paddingHorizontal={5} paddingBottom={3}>
          <TextField size={3} placeholder="Search" value={query} onChangeText={setQuery} autoFocus />
        </Box>
      ) : null}

      <QueryBoundary>
        <Inbox query={query} />
      </QueryBoundary>
    </Box>
  )
}
