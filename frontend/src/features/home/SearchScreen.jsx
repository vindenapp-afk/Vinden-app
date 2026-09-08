import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon, Cross2Icon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import PostCard from '../../components/PostCard.jsx'
import PersonRow from '../../components/PersonRow.jsx'
import CommunityCard from '../../components/CommunityCard.jsx'
import Chip from '../../components/Chip.jsx'
import { POSTS } from '../../data/feedData.js'
import { COMMUNITIES } from '../../data/mockData.js'
import { PEOPLE, RECENT_SEARCH_POST_IDS, SEARCH_TABS } from '../../data/searchData.js'

// Only one mock search result has a matching full profile built out —
// everyone else in PEOPLE is a lighter-weight card with no profile page yet.
const PERSON_PROFILE_IDS = { u1: 'ananya-mehta' }

export default function SearchScreen({ profile, setProfile }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('All')

  const joinedIds = profile?.communities || []
  const toggleJoin = (id) => {
    const communities = joinedIds.includes(id) ? joinedIds.filter((c) => c !== id) : [...joinedIds, id]
    setProfile?.((p) => ({ ...p, communities }))
  }

  const q = query.trim().toLowerCase()
  const isSearching = q.length > 0

  const { people, communities, posts } = useMemo(() => {
    if (!isSearching) return { people: [], communities: [], posts: [] }
    return {
      people: PEOPLE.filter((p) => p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q)),
      communities: COMMUNITIES.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          c.tags.some((t) => t.toLowerCase().includes(q))
      ),
      posts: POSTS.filter((p) => p.text.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)),
    }
  }, [q, isSearching])

  const recentPosts = RECENT_SEARCH_POST_IDS.map((id) => POSTS.find((p) => p.id === id)).filter(Boolean)
  const hasResults = people.length > 0 || communities.length > 0 || posts.length > 0

  const showPeople = tab === 'All' || tab === 'People'
  const showCommunities = tab === 'All' || tab === 'Communities'
  const showPosts = tab === 'All' || tab === 'Posts'

  return (
    <PhoneShell>
      <Flex direction="column" pt="1" gap="4" pb="6">
        <Flex align="center" gap="2" px="5">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <TextField.Root
            size="3"
            placeholder="Search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: 1 }}
          >
            <TextField.Slot>
              <MagnifyingGlassIcon />
            </TextField.Slot>
            {query && (
              <TextField.Slot side="right">
                <IconButton size="1" variant="ghost" color="gray" onClick={() => setQuery('')} aria-label="Clear">
                  <Cross2Icon />
                </IconButton>
              </TextField.Slot>
            )}
          </TextField.Root>
        </Flex>

        {isSearching && (
          <Flex gap="2" px="5" style={{ overflowX: 'auto' }} className="no-scrollbar">
            {SEARCH_TABS.map((t) => (
              <Chip key={t} label={t} selected={tab === t} onClick={() => setTab(t)} />
            ))}
          </Flex>
        )}

        {!isSearching && (
          <Flex direction="column" gap="1" px="5">
            <Flex align="center" justify="between">
              <Heading size="4">Recent</Heading>
              <Text size="2" color="gray" weight="medium" className="tap-target" onClick={() => setQuery('')}>
                Clear
              </Text>
            </Flex>
            <Flex direction="column">
              {recentPosts.map((post) => (
                <PostCard key={post.id} post={post} />
              ))}
            </Flex>
          </Flex>
        )}

        {isSearching && !hasResults && (
          <Flex direction="column" align="center" justify="center" gap="2" py="8" px="5">
            <Text size="2" color="gray" align="center">
              No results found for &quot;{query}&quot;.
            </Text>
          </Flex>
        )}

        {isSearching && hasResults && (
          <Flex direction="column" gap="5" px="5">
            {showPeople && people.length > 0 && (
              <Flex direction="column" gap="1">
                {tab === 'All' && (
                  <Heading size="3" mb="1">
                    People
                  </Heading>
                )}
                <Flex direction="column">
                  {(tab === 'All' ? people.slice(0, 3) : people).map((p) => (
                    <PersonRow
                      key={p.id}
                      person={p}
                      onOpen={PERSON_PROFILE_IDS[p.id] ? () => navigate(`/profile/${PERSON_PROFILE_IDS[p.id]}`) : undefined}
                    />
                  ))}
                </Flex>
              </Flex>
            )}

            {showCommunities && communities.length > 0 && (
              <Flex direction="column" gap="3">
                {tab === 'All' && (
                  <Heading size="3">
                    Communities
                  </Heading>
                )}
                {(tab === 'All' ? communities.slice(0, 2) : communities).map((c) => (
                  <CommunityCard
                    key={c.id}
                    community={c}
                    joined={joinedIds.includes(c.id)}
                    onToggleJoin={() => toggleJoin(c.id)}
                    onOpen={() => {}}
                  />
                ))}
              </Flex>
            )}

            {showPosts && posts.length > 0 && (
              <Flex direction="column">
                {tab === 'All' && (
                  <Heading size="3" mb="1">
                    Posts
                  </Heading>
                )}
                {posts.map((post) => (
                  <PostCard key={post.id} post={post} />
                ))}
              </Flex>
            )}
          </Flex>
        )}
      </Flex>
    </PhoneShell>
  )
}
