import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Box, IconButton, Button, TextField, Badge, Heading } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useCommunity, useCommunityMembers } from '../../services/communities.hooks.js'
import { avatarColorFor } from '../../services/feed.js'

function initials(name) {
  return name.split(' ').map((p) => p[0]).filter(Boolean).join('').slice(0, 2).toUpperCase()
}

function MembersView({ id }) {
  const navigate = useNavigate()
  const { data: community } = useCommunity(id)
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useCommunityMembers(id)
  const [query, setQuery] = useState('')

  const members = useMemo(() => {
    if (!query.trim()) return data.members
    const q = query.toLowerCase()
    return data.members.filter((m) => m.name.toLowerCase().includes(q))
  }, [data.members, query])

  return (
    <Flex direction="column" pb="6">
      <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
        <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
          <ArrowLeftIcon width="20" height="20" />
        </IconButton>
        <Heading as="h2" size="3" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 240 }}>
          {community.name} · Members
        </Heading>
        <Box style={{ width: 32 }} />
      </Flex>

      <Box px="5" pb="3">
        <TextField.Root size="2" placeholder="Search members" aria-label="Search members" value={query} onChange={(e) => setQuery(e.target.value)}>
          <TextField.Slot>
            <MagnifyingGlassIcon />
          </TextField.Slot>
        </TextField.Root>
      </Box>

      <Text size="1" weight="bold" color="gray" px="5" pb="2" style={{ letterSpacing: 0.4 }}>
        {community.memberCountLabel.toUpperCase()}
      </Text>

      <Flex direction="column" px="5">
        {members.length === 0 && (
          <Text size="2" color="gray" py="4">No members match &quot;{query}&quot;.</Text>
        )}
        {members.map((m) => (
          <Flex
            key={m.id ?? m.name}
            align="center"
            justify="between"
            py="3"
            className={m.username ? 'tap-target' : undefined}
            onClick={m.username ? () => navigate(`/profile/${m.username}`) : undefined}
            style={{ borderBottom: '1px solid var(--gray-4)' }}
          >
            <Flex align="center" gap="3" style={{ minWidth: 0 }}>
              <Flex align="center" justify="center" style={{ width: 40, height: 40, borderRadius: '50%', background: avatarColorFor(m.id ?? m.name), flexShrink: 0, overflow: 'hidden' }}>
                {m.avatarUrl
                  ? <img src={m.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <Text size="2" weight="bold" style={{ color: 'white' }}>{initials(m.name)}</Text>}
              </Flex>
              <Box style={{ minWidth: 0 }}>
                <Text size="2" weight="bold" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {m.name}
                </Text>
                <Text size="1" color="gray">{m.headline || m.roleLabel}</Text>
              </Box>
            </Flex>
            {m.role !== 'member' && (
              <Badge color={m.role === 'admin' ? 'amber' : m.role === 'moderator' ? 'orange' : 'blue'} variant="soft" radius="full">
                {m.roleLabel}
              </Badge>
            )}
          </Flex>
        ))}
      </Flex>

      {hasNextPage && (
        <Flex justify="center" pt="4">
          <Button size="2" variant="soft" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </Flex>
      )}
    </Flex>
  )
}

export default function CommunityMembersScreen() {
  const { id } = useParams()
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <QueryBoundary
        key={id}
        fallback={(err, retry) => (
          <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
            <Text color="gray">{err?.message || 'Community not found.'}</Text>
            <Button onClick={() => navigate('/community')}>Back to Communities</Button>
            <Button variant="soft" onClick={retry}>Retry</Button>
          </Flex>
        )}
      >
        <MembersView id={id} />
      </QueryBoundary>
    </PhoneShell>
  )
}
