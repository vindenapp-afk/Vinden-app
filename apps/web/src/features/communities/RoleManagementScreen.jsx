import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Box, IconButton, Button, TextField, Select, Heading, Callout, Badge } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon, ExclamationTriangleIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useCommunity, useCommunityMembers, useCommunityAdmin } from '../../services/communities.hooks.js'
import { avatarColorFor } from '../../services/feed.js'
import { goBack } from '../../utils/goBack.js'

const ROLES = ['admin', 'moderator', 'analyst', 'member']
const ROLE_LABEL = { admin: 'Admin', moderator: 'Moderator', analyst: 'Analyst', member: 'Member' }

function initials(name) {
  return name.split(' ').map((p) => p[0]).filter(Boolean).join('').slice(0, 2).toUpperCase()
}

function RolesView({ id }) {
  const navigate = useNavigate()
  const { data: community } = useCommunity(id)
  const { data } = useCommunityMembers(id)
  const { setRole } = useCommunityAdmin(id)
  const [query, setQuery] = useState('')
  const [error, setError] = useState(null)
  const [savedId, setSavedId] = useState(null)
  // Only admins may change roles (the API refuses anyone else), so other
  // roles see a read-only list.
  const canEdit = community.myRole === 'admin'

  const members = useMemo(() => {
    if (!query.trim()) return data.members
    const q = query.toLowerCase()
    return data.members.filter((m) => m.name.toLowerCase().includes(q))
  }, [data.members, query])

  const changeRole = (member, role) => {
    setError(null)
    setRole.mutate(
      { userId: member.id, role },
      {
        onSuccess: () => {
          setSavedId(member.id)
          setTimeout(() => setSavedId(null), 1500)
        },
        onError: (err) => setError(err?.message || 'Could not update that role.'),
      },
    )
  }

  return (
    <Flex direction="column" pb="6" style={{ flex: 1 }}>
      <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
        <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
          <ArrowLeftIcon width="20" height="20" />
        </IconButton>
        <Heading as="h2" size="3">Roles · {community.name}</Heading>
        <Box style={{ width: 32 }} />
      </Flex>

      <Box px="5" pb="3">
        <TextField.Root size="2" placeholder="Search members" aria-label="Search members" value={query} onChange={(e) => setQuery(e.target.value)}>
          <TextField.Slot>
            <MagnifyingGlassIcon />
          </TextField.Slot>
        </TextField.Root>
      </Box>

      {!canEdit && (
        <Box px="5" pb="2">
          <Text size="2" color="gray">Only community admins can change roles.</Text>
        </Box>
      )}

      {error && (
        <Box px="5" pb="2">
          <Callout.Root color="red" size="1">
            <Callout.Icon><ExclamationTriangleIcon /></Callout.Icon>
            <Callout.Text>{error}</Callout.Text>
          </Callout.Root>
        </Box>
      )}

      <Flex direction="column" px="5" style={{ flex: 1 }}>
        {members.map((m) => (
          <Flex key={m.id ?? m.name} align="center" justify="between" py="3" style={{ borderBottom: '1px solid var(--gray-4)' }}>
            <Flex align="center" gap="3" style={{ minWidth: 0 }}>
              <Flex align="center" justify="center" style={{ width: 36, height: 36, borderRadius: '50%', background: avatarColorFor(m.id ?? m.name), flexShrink: 0 }}>
                <Text size="2" weight="bold" style={{ color: 'white' }}>{initials(m.name)}</Text>
              </Flex>
              <Box style={{ minWidth: 0 }}>
                <Text size="2" weight="bold" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {m.name}
                </Text>
                <Text size="1" color={savedId === m.id ? 'green' : 'gray'}>
                  {savedId === m.id ? 'Saved' : m.headline || m.roleLabel}
                </Text>
              </Box>
            </Flex>
            {canEdit ? (
              <Select.Root
                value={m.role}
                onValueChange={(v) => changeRole(m, v)}
                disabled={!m.id || setRole.isPending}
              >
                <Select.Trigger aria-label={`Role for ${m.name}`} variant="soft" />
                <Select.Content>
                  {ROLES.map((r) => (
                    <Select.Item key={r} value={r}>{ROLE_LABEL[r]}</Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            ) : (
              <Badge color="gray" variant="soft">{ROLE_LABEL[m.role] ?? m.role}</Badge>
            )}
          </Flex>
        ))}
      </Flex>
    </Flex>
  )
}

export default function RoleManagementScreen() {
  const { id } = useParams()
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <QueryBoundary
        key={id}
        fallback={(err, retry) => (
          <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
            <Text color="gray">{err?.message || 'You can’t manage roles here.'}</Text>
            <Button onClick={() => goBack(navigate)}>Go Back</Button>
            <Button variant="soft" onClick={retry}>Retry</Button>
          </Flex>
        )}
      >
        <RolesView id={id} />
      </QueryBoundary>
    </PhoneShell>
  )
}
