import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box } from '@radix-ui/themes'
import { ArrowLeftIcon, PersonIcon } from '@radix-ui/react-icons'
import { BadgeCheck } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useConnections, useConnectionActions } from '../../services/connections.hooks.js'
import { connectionName } from '../../services/connections.js'
import { avatarColorFor } from '../../services/feed.js'

function Row({ c, children }) {
  const navigate = useNavigate()
  const u = c.user
  return (
    <Flex align="center" justify="between" py="3" gap="3" style={{ borderBottom: '1px solid var(--gray-3)' }}>
      <Flex
        align="center"
        gap="3"
        style={{ minWidth: 0 }}
        className="tap-target"
        onClick={() => u?.username && navigate(`/profile/${u.username}`)}
      >
        <Flex
          align="center"
          justify="center"
          style={{
            width: 40,
            height: 40,
            borderRadius: '50%',
            background: u?.avatarUrl ? `center/cover url(${u.avatarUrl})` : avatarColorFor(u?.id || c.id),
            flexShrink: 0,
          }}
        >
          {!u?.avatarUrl && <PersonIcon width="18" height="18" style={{ color: 'white' }} />}
        </Flex>
        <Box style={{ minWidth: 0 }}>
          <Flex align="center" gap="1">
            <Text size="2" weight="bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {connectionName(u)}
            </Text>
            {u?.isVerified && <BadgeCheck size={13} color="#3B82F6" fill="#3B82F6" strokeWidth={2} />}
          </Flex>
          {u?.headline && (
            <Text size="1" color="gray" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>
              {u.headline}
            </Text>
          )}
        </Box>
      </Flex>
      <Flex align="center" gap="2" flexShrink="0">
        {children}
      </Flex>
    </Flex>
  )
}

function LoadMore({ query }) {
  if (!query.hasNextPage) return null
  return (
    <Flex justify="center" py="3">
      <Button size="1" variant="soft" color="gray" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
        {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
      </Button>
    </Flex>
  )
}

function ActionError({ error }) {
  if (!error) return null
  return <Text size="1" color="red" as="p" mt="2">{error.message || 'Something went wrong. Try again.'}</Text>
}

function PendingList() {
  const query = useConnections('pending')
  const { data } = query
  const actions = useConnectionActions()
  const busy = actions.respond.isPending

  if (data.connections.length === 0) {
    return <Flex justify="center" py="8"><Text size="2" color="gray">No pending requests.</Text></Flex>
  }
  return (
    <Flex direction="column">
      <ActionError error={actions.respond.error} />
      {data.connections.map((c) => (
        <Row key={c.id} c={c}>
          {c.direction === 'incoming' ? (
            <>
              <Button size="1" disabled={busy} onClick={() => actions.respond.mutate({ id: c.id, action: 'accept' })}>
                Accept
              </Button>
              <Button size="1" variant="soft" color="gray" disabled={busy} onClick={() => actions.respond.mutate({ id: c.id, action: 'decline' })}>
                Decline
              </Button>
            </>
          ) : (
            <Button size="1" variant="soft" color="gray" disabled={busy} onClick={() => actions.respond.mutate({ id: c.id, action: 'withdraw' })}>
              Withdraw
            </Button>
          )}
        </Row>
      ))}
      <LoadMore query={query} />
    </Flex>
  )
}

function AcceptedList() {
  const navigate = useNavigate()
  const query = useConnections('accepted')
  const { data } = query
  const actions = useConnectionActions()

  if (data.connections.length === 0) {
    return <Flex justify="center" py="8"><Text size="2" color="gray">No connections yet.</Text></Flex>
  }
  return (
    <Flex direction="column">
      <ActionError error={actions.remove.error} />
      {data.connections.map((c) => (
        <Row key={c.id} c={c}>
          <Button size="1" variant="soft" onClick={() => navigate('/messages')}>Message</Button>
          <Button size="1" variant="ghost" color="red" disabled={actions.remove.isPending} onClick={() => actions.remove.mutate(c.id)}>
            Remove
          </Button>
        </Row>
      ))}
      <LoadMore query={query} />
    </Flex>
  )
}

export default function ConnectionsScreen() {
  const navigate = useNavigate()
  const [tab, setTab] = useState('Requests')

  return (
    <PhoneShell>
      <Flex direction="column" style={{ flex: 1 }}>
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Connections</Heading>
        </Flex>

        <Flex align="center" gap="5" px="5" style={{ borderBottom: '1px solid var(--gray-4)' }}>
          {['Requests', 'Connections'].map((t) => (
            <Text
              key={t}
              size="2"
              weight="bold"
              className="tap-target"
              onClick={() => setTab(t)}
              style={{
                color: tab === t ? 'var(--accent-9)' : 'var(--gray-11)',
                paddingBottom: 8,
                borderBottom: tab === t ? '2px solid var(--accent-9)' : '2px solid transparent',
              }}
            >
              {t}
            </Text>
          ))}
        </Flex>

        <Box px="5" style={{ flex: 1 }}>
          <QueryBoundary key={tab}>
            {tab === 'Requests' ? <PendingList /> : <AcceptedList />}
          </QueryBoundary>
        </Box>
      </Flex>
    </PhoneShell>
  )
}
