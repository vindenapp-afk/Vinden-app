import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Box, IconButton, Button, TextField, Select, Heading } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { COMMUNITY_ROLE_OPTIONS } from '../../data/communityAdminData.js'

// Figma's layer tree names this frame "Auto-Add Moderators", but the frame
// itself is the Roles screen: a searchable member list where each row picks
// a role from a dropdown, saved back into the community's membersList via a
// single "Save Roles" action.
export default function RoleManagementScreen({ communities, setCommunities }) {
  const navigate = useNavigate()
  const { id } = useParams()
  const community = communities.find((c) => c.id === id)
  const [query, setQuery] = useState('')
  const [roleDrafts, setRoleDrafts] = useState(() =>
    Object.fromEntries((community?.membersList || []).map((m) => [m.id, m.role || 'Member']))
  )
  const [saved, setSaved] = useState(false)

  if (!community) {
    return (
      <PhoneShell>
        <Flex direction="column" align="center" justify="center" style={{ flex: 1 }} gap="3">
          <Text color="gray">Community not found.</Text>
          <Button onClick={() => navigate('/community')}>Back to Communities</Button>
        </Flex>
      </PhoneShell>
    )
  }

  const members = (community.membersList || []).filter((m) => m.name.toLowerCase().includes(query.toLowerCase()))

  const setRole = (memberId, role) => setRoleDrafts((prev) => ({ ...prev, [memberId]: role }))

  const saveRoles = () => {
    setCommunities((prev) =>
      prev.map((c) =>
        c.id !== community.id
          ? c
          : { ...c, membersList: (c.membersList || []).map((m) => ({ ...m, role: roleDrafts[m.id] || m.role })) }
      )
    )
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6" style={{ flex: 1 }}>
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="3">Roles</Heading>
          <Box style={{ width: 32 }} />
        </Flex>

        <Box px="5" pb="3">
          <TextField.Root size="2" placeholder="Search members" aria-label="Search members" value={query} onChange={(e) => setQuery(e.target.value)}>
            <TextField.Slot>
              <MagnifyingGlassIcon />
            </TextField.Slot>
          </TextField.Root>
        </Box>

        <Flex direction="column" px="5" style={{ flex: 1 }}>
          {members.map((m) => (
            <Flex key={m.id} align="center" justify="between" py="3" style={{ borderBottom: '1px solid var(--gray-4)' }}>
              <Flex align="center" gap="3" style={{ minWidth: 0 }}>
                <Flex align="center" justify="center" style={{ width: 36, height: 36, borderRadius: '50%', background: m.avatarColor, flexShrink: 0 }}>
                  <Text size="2" weight="bold" style={{ color: 'white' }}>
                    {m.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}
                  </Text>
                </Flex>
                <Box style={{ minWidth: 0 }}>
                  <Text size="2" weight="bold" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {m.name}
                  </Text>
                  <Text size="1" color="gray">Member since {community.createdDate}</Text>
                </Box>
              </Flex>
              <Select.Root value={roleDrafts[m.id] || 'Member'} onValueChange={(v) => setRole(m.id, v)}>
                <Select.Trigger aria-label={`Role for ${m.name}`} variant="soft" />
                <Select.Content>
                  {COMMUNITY_ROLE_OPTIONS.map((r) => (
                    <Select.Item key={r} value={r}>{r}</Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            </Flex>
          ))}
        </Flex>

        <Box px="5" pt="3">
          <Button size="3" style={{ width: '100%' }} onClick={saveRoles}>
            {saved ? 'Saved!' : 'Save Roles'}
          </Button>
        </Box>
      </Flex>
    </PhoneShell>
  )
}
