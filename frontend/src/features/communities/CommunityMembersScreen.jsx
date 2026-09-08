import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Box, IconButton, Button, TextField, Badge, Heading } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { getMemberReputation, isSeniorMember } from '../../data/communityAdminData.js'

// "Community / Members · Reputation" from Figma's Communities AI Layer
// additions — a searchable member list blending each person's community
// role with their top peer-verified skill from the Work section.
export default function CommunityMembersScreen({ communities }) {
  const navigate = useNavigate()
  const { id } = useParams()
  const community = communities.find((c) => c.id === id)
  const [query, setQuery] = useState('')
  const [following, setFollowing] = useState([])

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
  const toggleFollow = (id) => setFollowing((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]))

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="3" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 240 }}>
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
          {community.memberCountLabel?.toUpperCase()}
        </Text>

        <Flex direction="column" px="5">
          {members.map((m) => {
            const reputation = getMemberReputation(m)
            const senior = isSeniorMember(m)
            const isFollowing = following.includes(m.id)
            return (
              <Flex key={m.id} align="center" justify="between" py="3" style={{ borderBottom: '1px solid var(--gray-4)' }}>
                <Flex align="center" gap="3" style={{ minWidth: 0 }}>
                  <Flex align="center" justify="center" style={{ width: 40, height: 40, borderRadius: '50%', background: m.avatarColor, flexShrink: 0 }}>
                    <Text size="2" weight="bold" style={{ color: 'white' }}>
                      {m.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}
                    </Text>
                  </Flex>
                  <Box style={{ minWidth: 0 }}>
                    <Flex align="center" gap="2">
                      <Text size="2" weight="bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {m.name}
                      </Text>
                      {senior && (
                        <Badge color="amber" variant="soft" radius="full">Senior</Badge>
                      )}
                    </Flex>
                    <Text size="1" color="gray">
                      {reputation ? `${reputation.skill} · Vouched by ${reputation.vouchedBy} peers` : m.role || 'Member'}
                    </Text>
                  </Box>
                </Flex>
                <Button size="1" variant={isFollowing ? 'soft' : 'outline'} onClick={() => toggleFollow(m.id)}>
                  {isFollowing ? 'Following' : 'Follow'}
                </Button>
              </Flex>
            )
          })}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
