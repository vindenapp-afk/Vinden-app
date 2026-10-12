import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Box, VisuallyHidden } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon, Cross2Icon, ChevronRightIcon } from '@radix-ui/react-icons'
import { BadgeCheck } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import PersonRow from '../../components/PersonRow.jsx'
import Chip from '../../components/Chip.jsx'
import { avatarColorFor } from '../../services/feed.js'
import {
  useSearchResults,
  useRecentSearches,
  useClearRecentSearches,
  useDebounced,
} from '../../services/search.hooks.js'
import { SEARCH_TABS } from '../../services/search.js'

function Section({ title, show, children }) {
  if (!show) return null
  return (
    <Flex direction="column" gap="2">
      {title && <Heading as="h2" size="3">{title}</Heading>}
      {children}
    </Flex>
  )
}

function PostResultRow({ post, onOpen }) {
  return (
    <Flex align="center" justify="between" py="3" className="tap-target" onClick={onOpen} style={{ borderBottom: '1px solid var(--gray-4)' }}>
      <Box style={{ minWidth: 0 }}>
        {post.title && <Text size="2" weight="bold" style={{ display: 'block' }}>{post.title}</Text>}
        <Text size="2" color="gray" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          {post.body || 'View post'}
        </Text>
      </Box>
      <ChevronRightIcon style={{ color: 'var(--gray-8)', flexShrink: 0 }} />
    </Flex>
  )
}

function SimpleRow({ title, subtitle, onOpen }) {
  return (
    <Flex align="center" justify="between" py="3" className="tap-target" onClick={onOpen} style={{ borderBottom: '1px solid var(--gray-4)' }}>
      <Box style={{ minWidth: 0 }}>
        <Text size="2" weight="bold" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</Text>
        {subtitle && <Text size="1" color="gray" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subtitle}</Text>}
      </Box>
      <ChevronRightIcon style={{ color: 'var(--gray-8)', flexShrink: 0 }} />
    </Flex>
  )
}

function Results({ query, tab }) {
  const navigate = useNavigate()
  const { data, isLoading, isError } = useSearchResults(query, tab)

  if (isLoading) return <Text size="2" color="gray" px="5">Searching…</Text>
  if (isError) return <Text size="2" color="gray" px="5">Search is unavailable right now.</Text>
  if (!data) return null

  const { posts = [], people = [], communities = [], events = [] } = data
  const total = posts.length + people.length + communities.length + events.length
  if (total === 0) {
    return (
      <Flex direction="column" align="center" justify="center" gap="2" py="8" px="5">
        <Text size="2" color="gray" align="center">No results found for &quot;{query.trim()}&quot;.</Text>
      </Flex>
    )
  }

  const showAll = tab === 'all'
  const slice = (arr, n) => (showAll ? arr.slice(0, n) : arr)

  return (
    <Flex direction="column" gap="5" px="5">
      <Section title={showAll ? 'People' : null} show={(showAll || tab === 'people') && people.length > 0}>
        {slice(people, 3).map((p) => (
          <Flex key={p.id} align="center" gap="2">
            <PersonRow
              person={{ ...p, role: p.headline, avatarColor: avatarColorFor(p.id) }}
              onOpen={() => p.username && navigate(`/profile/${p.username}`)}
            />
            {p.verified && <BadgeCheck size={14} style={{ color: 'var(--accent-9)' }} />}
          </Flex>
        ))}
      </Section>

      <Section title={showAll ? 'Communities' : null} show={(showAll || tab === 'communities') && communities.length > 0}>
        {slice(communities, 3).map((c) => (
          <SimpleRow key={c.id} title={c.name} subtitle={c.stat} onOpen={() => navigate(`/community/${c.id}`)} />
        ))}
      </Section>

      <Section title={showAll ? 'Events' : null} show={(showAll || tab === 'events') && events.length > 0}>
        {slice(events, 3).map((e) => (
          <SimpleRow key={e.id} title={e.title} subtitle={[e.dateLabel, e.venue].filter(Boolean).join(' · ')} onOpen={() => navigate(`/events/${e.id}`)} />
        ))}
      </Section>

      <Section title={showAll ? 'Posts' : null} show={(showAll || tab === 'posts') && posts.length > 0}>
        {slice(posts, 5).map((p) => (
          <PostResultRow key={p.id} post={p} onOpen={() => navigate(`/posts/${p.id}`)} />
        ))}
      </Section>
    </Flex>
  )
}

export default function SearchScreen() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('all')
  const debounced = useDebounced(query, 300)
  const isSearching = debounced.trim().length > 0

  const { data: recent = [] } = useRecentSearches()
  const clearRecent = useClearRecentSearches()

  return (
    <PhoneShell>
      <Flex direction="column" pt="1" gap="4" pb="6">
        <VisuallyHidden><h1>Search</h1></VisuallyHidden>
        <Flex align="center" gap="2" px="5">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <TextField.Root size="3" placeholder="Search" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} style={{ flex: 1 }}>
            <TextField.Slot><MagnifyingGlassIcon /></TextField.Slot>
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
              <Chip key={t.key} label={t.label} selected={tab === t.key} onClick={() => setTab(t.key)} />
            ))}
          </Flex>
        )}

        {!isSearching && (
          <Flex direction="column" gap="1" px="5">
            <Flex align="center" justify="between">
              <Heading as="h2" size="4">Recent</Heading>
              {recent.length > 0 && (
                <Text size="2" color="gray" weight="medium" className="tap-target" onClick={() => clearRecent.mutate()}>
                  Clear
                </Text>
              )}
            </Flex>
            {recent.length === 0 ? (
              <Text size="2" color="gray" py="4">Your recent searches will show up here.</Text>
            ) : (
              <Flex direction="column">
                {recent.map((r) => (
                  <Flex key={r} align="center" gap="2" py="2" className="tap-target" onClick={() => setQuery(r)}>
                    <MagnifyingGlassIcon style={{ color: 'var(--gray-8)' }} />
                    <Text size="2">{r}</Text>
                  </Flex>
                ))}
              </Flex>
            )}
          </Flex>
        )}

        {isSearching && <Results query={debounced} tab={tab} />}
      </Flex>
    </PhoneShell>
  )
}
