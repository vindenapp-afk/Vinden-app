import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Box } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon, Cross2Icon, CheckIcon, PersonIcon } from '@radix-ui/react-icons'
import { VolumeX, Users } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import { CONVERSATIONS } from '../../data/messagesData.js'
import { useSearchToggle } from '../../hooks/useSearchToggle.js'

function ConversationRow({ convo, onOpen }) {
  const lastFromMe = convo.messages[convo.messages.length - 1]?.from === 'me'
  const isCommunity = convo.type === 'community'

  return (
    <Flex align="center" gap="3" py="3" className="tap-target" onClick={onOpen}>
      <Flex
        align="center"
        justify="center"
        style={{ width: 44, height: 44, borderRadius: '50%', background: convo.avatarColor, flexShrink: 0 }}
      >
        {isCommunity ? <Users size={18} color="white" /> : <PersonIcon width="18" height="18" style={{ color: 'white' }} />}
      </Flex>
      <Box style={{ minWidth: 0, flex: 1 }}>
        <Flex align="center" justify="between" gap="2">
          <Text size="2" weight="bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {convo.name}
          </Text>
          <Text size="1" color="gray" style={{ flexShrink: 0 }}>{convo.time}</Text>
        </Flex>
        <Flex align="center" justify="between" gap="2">
          <Flex align="center" gap="1" style={{ minWidth: 0 }}>
            {lastFromMe && <CheckIcon width="14" height="14" style={{ color: 'var(--gray-9)', flexShrink: 0 }} />}
            <Text size="2" color="gray" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {convo.lastMessage}
            </Text>
          </Flex>
          {isCommunity ? (
            <Flex align="center" gap="1" style={{ flexShrink: 0 }}>
              <Text size="1" color="gray">{convo.membersLabel}</Text>
              {convo.muted && <VolumeX size={13} style={{ color: 'var(--gray-8)' }} />}
            </Flex>
          ) : (
            convo.unread > 0 && (
              <Flex
                align="center"
                justify="center"
                style={{ minWidth: 18, height: 18, borderRadius: 999, background: 'var(--accent-9)', padding: '0 5px', flexShrink: 0 }}
              >
                <Text size="1" weight="bold" style={{ color: 'white' }}>{convo.unread}</Text>
              </Flex>
            )
          )}
        </Flex>
      </Box>
    </Flex>
  )
}

export default function MessagesScreen() {
  const navigate = useNavigate()
  const { searchOpen: searching, query, setQuery, toggleSearch } = useSearchToggle()

  const filtered = query.trim()
    ? CONVERSATIONS.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()))
    : CONVERSATIONS

  return (
    <PhoneShell footer={<BottomNav />}>
      <Flex direction="column" px="5" pt="1" pb="2">
        <Flex align="center" justify="between" mb="2">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Messages</Heading>
          <IconButton
            variant="ghost"
            color="gray"
            aria-label="Search"
            onClick={toggleSearch}
          >
            {searching ? <Cross2Icon width="18" height="18" /> : <MagnifyingGlassIcon width="18" height="18" />}
          </IconButton>
        </Flex>

        {searching && (
          <Box mb="2">
            <TextField.Root size="3" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus>
              <TextField.Slot>
                <MagnifyingGlassIcon />
              </TextField.Slot>
            </TextField.Root>
          </Box>
        )}

        <Flex direction="column">
          {filtered.length === 0 ? (
            <Flex justify="center" py="8">
              <Text size="2" color="gray">No conversations found.</Text>
            </Flex>
          ) : (
            filtered.map((c) => <ConversationRow key={c.id} convo={c} onOpen={() => navigate(`/messages/${c.id}`)} />)
          )}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
