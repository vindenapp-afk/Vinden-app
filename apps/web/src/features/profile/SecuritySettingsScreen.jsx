import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box, Separator } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import { Smartphone } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useSessions, useRevokeSession } from '../../services/identity.hooks.js'
import { goBack } from '../../utils/goBack.js'

function fmt(ts) {
  if (ts == null) return ''
  const d = new Date(typeof ts === 'number' ? ts : ts)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString()
}

function Sessions() {
  const { data: sessions } = useSessions()
  const revoke = useRevokeSession()

  if (sessions.length === 0) {
    return <Text size="2" color="gray">No active sessions.</Text>
  }
  const ordered = [...sessions].sort((a, b) => Number(!!b.isCurrent) - Number(!!a.isCurrent))
  return (
    <>
      {ordered.map((s) => (
        <Flex key={s.id} align="center" justify="between">
          <Flex align="center" gap="3">
            <Smartphone size={18} style={{ color: 'var(--gray-10)' }} />
            <Box>
              <Text size="2" weight="bold" style={{ display: 'block' }}>
                {s.isCurrent ? 'This device' : s.status || 'Session'}
              </Text>
              <Text size="1" color="gray">
                {[s.createdAt && `Signed in ${fmt(s.createdAt)}`, s.lastActiveAt && `Last active ${fmt(s.lastActiveAt)}`, s.expireAt && `Expires ${fmt(s.expireAt)}`]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Box>
          </Flex>
          <Button
            size="2"
            variant="soft"
            color="red"
            disabled={revoke.isPending}
            onClick={() => revoke.mutate(s.id)}
          >
            {s.isCurrent ? 'Sign out' : 'Revoke'}
          </Button>
        </Flex>
      ))}
    </>
  )
}

export default function SecuritySettingsScreen() {
  const navigate = useNavigate()

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => goBack(navigate)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Security & Access</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="6">
          <Flex direction="column" gap="3">
            <Heading as="h2" size="4">Password</Heading>
            <Text size="2" color="gray">Password management isn&apos;t available yet.</Text>
          </Flex>

          <Separator size="4" my="1" />

          <Flex direction="column" gap="3">
            <Heading as="h2" size="4">Active Sessions</Heading>
            <QueryBoundary
              fallback={() => <Text size="2" color="gray">Couldn&apos;t load sessions.</Text>}
            >
              <Sessions />
            </QueryBoundary>
          </Flex>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
