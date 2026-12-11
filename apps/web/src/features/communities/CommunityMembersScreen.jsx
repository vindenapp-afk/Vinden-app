import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Flex, Text, Box, IconButton, Button, TextField, Badge, Heading, DropdownMenu, AlertDialog } from '@radix-ui/themes'
import { ArrowLeftIcon, MagnifyingGlassIcon, DotsHorizontalIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useCommunity, useCommunityMembers, useCommunityAdmin } from '../../services/communities.hooks.js'
import { useAuth } from '../../state/AuthProvider.jsx'
import { avatarColorFor } from '../../services/feed.js'
import { goBack } from '../../utils/goBack.js'

function initials(name) {
  return name.split(' ').map((p) => p[0]).filter(Boolean).join('').slice(0, 2).toUpperCase()
}

// What the viewer may do to one member. Mirrors the API: admins can remove or
// ban anyone but themselves; moderators can ban plain members only.
function memberActions(myRole, member, myId) {
  if (!member.id || member.id === myId) return []
  if (myRole === 'admin') return ['remove', 'ban']
  if (myRole === 'moderator' && member.role !== 'admin' && member.role !== 'moderator') return ['ban']
  return []
}

const ACTION_COPY = {
  remove: { label: 'Remove from community', title: (n) => `Remove ${n}?`, body: 'They leave the community and can ask to join again later.', confirm: 'Remove' },
  ban: { label: 'Ban from community', title: (n) => `Ban ${n}?`, body: 'They leave the community and cannot join again unless an admin unbans them.', confirm: 'Ban' },
}

function MembersView({ id }) {
  const navigate = useNavigate()
  const { data: community } = useCommunity(id)
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useCommunityMembers(id)
  const [query, setQuery] = useState('')
  const { user } = useAuth()
  const admin = useCommunityAdmin(id)
  const [pending, setPending] = useState(null) // { action, member }
  const [actionError, setActionError] = useState('')
  const runAction = () => {
    if (!pending) return
    const { action, member } = pending
    const mutation = action === 'ban' ? admin.banMember : admin.removeMember
    const vars = action === 'ban' ? { userId: member.id } : member.id
    setActionError('')
    mutation.mutate(vars, {
      onSuccess: () => setPending(null),
      onError: (e) => setActionError(e?.message || 'Could not update this member. Please try again.'),
    })
  }
  const busy = admin.banMember.isPending || admin.removeMember.isPending

  const members = useMemo(() => {
    if (!query.trim()) return data.members
    const q = query.toLowerCase()
    return data.members.filter((m) => m.name.toLowerCase().includes(q))
  }, [data.members, query])

  return (
    <Flex direction="column" pb="6">
      <Flex align="center" justify="between" px="5" py="3" flexShrink="0">
        <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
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
            <Flex align="center" gap="2" style={{ flexShrink: 0 }}>
              {m.role !== 'member' && (
                <Badge color={m.role === 'admin' ? 'amber' : m.role === 'moderator' ? 'orange' : 'blue'} variant="soft">
                  {m.roleLabel}
                </Badge>
              )}
              {memberActions(community.myRole, m, user?.id).length > 0 && (
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger>
                    <IconButton size="1" variant="ghost" color="gray" aria-label={`Actions for ${m.name}`} onClick={(e) => e.stopPropagation()}>
                      <DotsHorizontalIcon />
                    </IconButton>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end" onClick={(e) => e.stopPropagation()}>
                    {memberActions(community.myRole, m, user?.id).map((a) => (
                      <DropdownMenu.Item key={a} color="red" onClick={() => { setActionError(''); setPending({ action: a, member: m }) }}>
                        {ACTION_COPY[a].label}
                      </DropdownMenu.Item>
                    ))}
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              )}
            </Flex>
          </Flex>
        ))}
      </Flex>

      <AlertDialog.Root open={!!pending} onOpenChange={(o) => { if (!o && !busy) setPending(null) }}>
        <AlertDialog.Content maxWidth="400px">
          <AlertDialog.Title>{pending ? ACTION_COPY[pending.action].title(pending.member.name) : ''}</AlertDialog.Title>
          <AlertDialog.Description size="2">{pending ? ACTION_COPY[pending.action].body : ''}</AlertDialog.Description>
          {actionError && <Text as="p" size="2" color="red" role="alert" mt="2">{actionError}</Text>}
          <Flex gap="3" mt="4" justify="end">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray" disabled={busy}>Cancel</Button>
            </AlertDialog.Cancel>
            <Button color="red" disabled={busy} onClick={runAction}>
              {busy ? 'Working…' : pending ? ACTION_COPY[pending.action].confirm : ''}
            </Button>
          </Flex>
        </AlertDialog.Content>
      </AlertDialog.Root>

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
