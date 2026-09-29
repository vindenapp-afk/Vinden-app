import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Box } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon, Cross2Icon, PersonIcon } from '@radix-ui/react-icons'
import { VolumeX, Users } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useSearchToggle } from '../../hooks/useSearchToggle.js'
import { useConversations, useUnreadCounts } from '../../services/messages.hooks.js'
import { useSocketEvent } from '../../realtime/SocketProvider.jsx'

function ConversationRow({ convo, onOpen }) {
  const isGroup = convo.type === 'community' || convo.type === 'group'
  return (
    <Flex align="center" gap="3" py="3" className="tap-target" onClick={onOpen}>
      <Flex align="center" justify="center" style={{ width: 44, height: 44, borderRadius: '50%', background: convo.avatarColor, flexShrink: 0, overflow: 'hidden' }}>
        {convo.avatarUrl
          ? <img src={convo.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : isGroup ? <Users size={18} color="white" /> : <PersonIcon width="18" height="18" style={{ color: 'white' }} />}
      </Flex>
      <Box style={{ minWidth: 0, flex: 1 }}>
        <Flex align="center" justify="between" gap="2">
          <Text size="2" weight="bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {convo.name}
          </Text>
          <Text size="1" color="gray" style={{ flexShrink: 0 }}>{convo.time}</Text>
        </Flex>
        <Flex align="center" justify="between" gap="2">
          <Text size="2" color={convo.unread > 0 ? undefined : 'gray'} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {convo.lastMessage}
          </Text>
          <Flex align="center" gap="1" style={{ flexShrink: 0 }}>
            {convo.muted && <VolumeX size={13} style={{ color: 'var(--gray-8)' }} />}
            {convo.unread > 0 && (
              <Flex align="center" justify="center" style={{ minWidth: 18, height: 18, borderRadius: 999, background: 'var(--accent-9)', padding: '0 5px' }}>
                <Text size="1" weight="bold" style={{ color: 'white' }}>{convo.unread}</Text>
              </Flex>
            )}
          </Flex>
        </Flex>
      </Box>
    </Flex>
  )
}

function Inbox({ query }) {
  const navigate = useNavigate()
  const { data } = useConversations(useSocketEvent)
  const { data: counts } = useUnreadCounts(useSocketEvent)

  const rows = useMemo(() => {
    const byId = counts?.byConversation ?? {}
    const merged = data.conversations.map((c) => ({ ...c, unread: byId[c.id] ?? c.unread }))
    const q = query.trim().toLowerCase()
    return q ? merged.filter((c) => c.name.toLowerCase().includes(q)) : merged
  }, [data.conversations, counts, query])

  if (rows.length === 0) {
    return (
      <Flex justify="center" py="8">
        <Text size="2" color="gray">{query.trim() ? 'No conversations found.' : 'No conversations yet.'}</Text>
      </Flex>
    )
  }
  return (
    <Flex direction="column">
      {rows.map((c) => (
        <ConversationRow key={c.id} convo={c} onOpen={() => navigate(`/messages/${c.id}`)} />
      ))}
    </Flex>
  )
}

export default function MessagesScreen() {
  const navigate = useNavigate()
  const { searchOpen: searching, query, setQuery, toggleSearch } = useSearchToggle()

  return (
    <PhoneShell footer={<BottomNav />}>
      <Flex direction="column" px="5" pt="1" pb="2">
        <Flex align="center" justify="between" mb="2">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Messages</Heading>
          <IconButton variant="ghost" color="gray" aria-label="Search" onClick={toggleSearch}>
            {searching ? <Cross2Icon width="18" height="18" /> : <MagnifyingGlassIcon width="18" height="18" />}
          </IconButton>
        </Flex>

        {searching && (
          <Box mb="2">
            <TextField.Root size="3" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus>
              <TextField.Slot><MagnifyingGlassIcon /></TextField.Slot>
            </TextField.Root>
          </Box>
        )}

        <QueryBoundary>
          <Inbox query={query} />
        </QueryBoundary>
      </Flex>
    </PhoneShell>
  )
}
