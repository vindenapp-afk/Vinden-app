import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button, Box, VisuallyHidden } from '@radix-ui/themes'
import { MagnifyingGlassIcon, PlusIcon, Cross2Icon } from '@radix-ui/react-icons'
import { Users, Compass } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import BottomNav from '../../components/BottomNav.jsx'
import CommunityCard from '../../components/CommunityCard.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useSearchToggle } from '../../hooks/useSearchToggle.js'
import {
  useMyCommunities,
  useRecommendedCommunities,
  useToggleMembership,
} from '../../services/communities.hooks.js'

// Below a handful of joined communities, the Joined tab's list ends and
// leaves most of the screen blank — nothing broken, just a first-impression
// gap for anyone who's joined only one or two. A light suggestion strip fills
// it, in the app's own visual language rather than another full CommunityCard.
const SUGGESTION_THRESHOLD = 3

function SuggestedCommunityRow({ community, onJoin, onOpen }) {
  return (
    <Flex align="center" gap="3" py="2">
      <Box
        className="tap-target"
        onClick={onOpen}
        aria-label={`Open ${community.name}`}
        style={{ width: 44, height: 44, borderRadius: 'var(--radius-3)', background: community.cover, flexShrink: 0 }}
      />
      <Box style={{ flex: 1, minWidth: 0 }}>
        <Text size="2" weight="bold" className="tap-target" onClick={onOpen} style={{ display: 'block' }}>
          {community.name}
        </Text>
        <Text size="1" color="gray">{community.memberCountLabel}</Text>
      </Box>
      <Button size="1" variant="soft" color={community.color} onClick={onJoin} style={{ flexShrink: 0 }}>
        Join
      </Button>
    </Flex>
  )
}

function CommunitiesView() {
  const navigate = useNavigate()
  const [tab, setTab] = useState('joined') // joined | discover
  const { searchOpen, query, setQuery, openSearch, closeSearch } = useSearchToggle()

  const { data: mine } = useMyCommunities()
  const { data: recommended } = useRecommendedCommunities()
  const toggle = useToggleMembership()

  const joinedIds = useMemo(() => new Set(mine.map((c) => c.id)), [mine])
  const notJoined = useMemo(() => recommended.filter((c) => !joinedIds.has(c.id)), [recommended, joinedIds])

  const toggleJoin = (community) => {
    toggle.mutate({ id: community.id, joined: joinedIds.has(community.id) })
  }

  const filtered = useMemo(() => {
    const base = tab === 'joined' ? mine : notJoined
    if (!query.trim()) return base
    return base.filter((c) => c.name.toLowerCase().includes(query.toLowerCase()))
  }, [tab, mine, notJoined, query])

  return (
    <>
      <VisuallyHidden>
        <Heading>Community</Heading>
      </VisuallyHidden>
      <Flex direction="column" px="5" pt="1" gap="4">
        <Flex align="center" justify="between">
          {searchOpen ? (
            <Flex align="center" gap="2" style={{ flex: 1 }}>
              <TextField.Root
                size="2"
                placeholder="Search communities"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{ flex: 1 }}
              >
                <TextField.Slot>
                  <MagnifyingGlassIcon />
                </TextField.Slot>
              </TextField.Root>
              <IconButton variant="ghost" color="gray" onClick={closeSearch} aria-label="Close search">
                <Cross2Icon />
              </IconButton>
            </Flex>
          ) : (
            <>
              <Flex gap="5">
                <Flex
                  align="center"
                  gap="2"
                  pb="2"
                  className="tap-target"
                  onClick={() => setTab('joined')}
                  style={{ borderBottom: tab === 'joined' ? '2px solid var(--accent-9)' : '2px solid transparent' }}
                >
                  <Users size={18} color={tab === 'joined' ? 'var(--accent-9)' : 'var(--gray-11)'} />
                  <Text size="4" weight="bold" style={{ color: tab === 'joined' ? 'var(--accent-9)' : 'var(--gray-11)' }}>
                    Joined
                  </Text>
                </Flex>
                <Flex
                  align="center"
                  gap="2"
                  pb="2"
                  className="tap-target"
                  onClick={() => setTab('discover')}
                  style={{ borderBottom: tab === 'discover' ? '2px solid var(--accent-9)' : '2px solid transparent' }}
                >
                  <Compass size={18} color={tab === 'discover' ? 'var(--accent-9)' : 'var(--gray-11)'} />
                  <Text size="4" weight="bold" style={{ color: tab === 'discover' ? 'var(--accent-9)' : 'var(--gray-11)' }}>
                    Discover
                  </Text>
                </Flex>
              </Flex>
              <Flex align="center" gap="3">
                <IconButton variant="ghost" color="gray" onClick={openSearch} aria-label="Search">
                  <MagnifyingGlassIcon width="18" height="18" />
                </IconButton>
                <Button size="2" onClick={() => navigate('/community/new')}>
                  <PlusIcon /> New
                </Button>
              </Flex>
            </>
          )}
        </Flex>

        {filtered.length === 0 && tab === 'joined' && !query.trim() && (
          <Flex direction="column" align="center" justify="center" gap="3" py="8">
            <Users size={36} color="var(--gray-7)" />
            <Heading as="h2" size="4" align="center">No communities yet</Heading>
            <Text size="2" color="gray" align="center">
              Join a community to see it here and get updates from people who share your interests.
            </Text>
            <Button size="2" onClick={() => setTab('discover')}>Discover communities</Button>
          </Flex>
        )}

        {filtered.length === 0 && (tab === 'discover' || query.trim()) && (
          <Flex direction="column" align="center" justify="center" gap="2" py="8">
            <Text size="2" color="gray" align="center">
              {query.trim() ? `No communities match "${query}".` : 'No communities to discover right now.'}
            </Text>
          </Flex>
        )}

        <Flex direction="column" gap="4" pb="4">
          {filtered.map((c, i) => (
            <CommunityCard
              key={c.id}
              community={c}
              joined={joinedIds.has(c.id)}
              onToggleJoin={() => toggleJoin(c)}
              onOpen={() => navigate(`/community/${c.id}`)}
              featured={tab === 'discover' && i === 0}
            />
          ))}
        </Flex>

        {tab === 'joined' && !query.trim() && filtered.length > 0 && filtered.length < SUGGESTION_THRESHOLD && notJoined.length > 0 && (
          <Flex direction="column" gap="1" pb="6">
            <Flex align="center" justify="between" mb="1">
              <Heading as="h2" size="3">More to discover</Heading>
              <Text size="2" color="accent" weight="medium" className="tap-target" onClick={() => setTab('discover')}>
                See all
              </Text>
            </Flex>
            <Flex direction="column">
              {notJoined.slice(0, 3).map((c) => (
                <SuggestedCommunityRow
                  key={c.id}
                  community={c}
                  onJoin={() => toggleJoin(c)}
                  onOpen={() => navigate(`/community/${c.id}`)}
                />
              ))}
            </Flex>
          </Flex>
        )}
      </Flex>
    </>
  )
}

export default function CommunitiesScreen() {
  return (
    <PhoneShell footer={<BottomNav />}>
      <QueryBoundary>
        <CommunitiesView />
      </QueryBoundary>
    </PhoneShell>
  )
}
