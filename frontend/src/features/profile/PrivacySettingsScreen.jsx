import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Select, Box, Button, Separator } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { VISIBILITY_OPTIONS, CONTACT_VISIBILITY_OPTIONS, BLOCKED_ACCOUNTS } from '../../data/settingsData.js'

export default function PrivacySettingsScreen() {
  const navigate = useNavigate()
  const [profileVisibility, setProfileVisibility] = useState(VISIBILITY_OPTIONS[0])
  const [activityVisibility, setActivityVisibility] = useState(VISIBILITY_OPTIONS[1])
  const [contactVisibility, setContactVisibility] = useState(CONTACT_VISIBILITY_OPTIONS[1])
  const [blocked, setBlocked] = useState(BLOCKED_ACCOUNTS)

  const unblock = (id) => setBlocked((prev) => prev.filter((b) => b.id !== id))

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Privacy & Visibility</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Who can see your profile</Text>
            <Select.Root value={profileVisibility} onValueChange={setProfileVisibility}>
              <Select.Trigger aria-label="Who can see your profile" variant="soft" style={{ width: '100%' }} />
              <Select.Content>
                {VISIBILITY_OPTIONS.map((o) => (
                  <Select.Item key={o} value={o}>{o}</Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Who can see your activity</Text>
            <Select.Root value={activityVisibility} onValueChange={setActivityVisibility}>
              <Select.Trigger aria-label="Who can see your activity" variant="soft" style={{ width: '100%' }} />
              <Select.Content>
                {VISIBILITY_OPTIONS.map((o) => (
                  <Select.Item key={o} value={o}>{o}</Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Contact info visibility</Text>
            <Select.Root value={contactVisibility} onValueChange={setContactVisibility}>
              <Select.Trigger aria-label="Contact info visibility" variant="soft" style={{ width: '100%' }} />
              <Select.Content>
                {CONTACT_VISIBILITY_OPTIONS.map((o) => (
                  <Select.Item key={o} value={o}>{o}</Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Flex>

          <Separator size="4" my="1" />

          <Flex direction="column" gap="3">
            <Heading size="4">Blocked Accounts</Heading>
            {blocked.length === 0 ? (
              <Text size="2" color="gray">You haven&apos;t blocked anyone.</Text>
            ) : (
              blocked.map((b) => (
                <Flex key={b.id} align="center" justify="between">
                  <Flex align="center" gap="3" style={{ minWidth: 0 }}>
                    <Flex align="center" justify="center" style={{ width: 36, height: 36, borderRadius: '50%', background: b.avatarColor, flexShrink: 0 }}>
                      <Text size="2" weight="bold" style={{ color: 'white' }}>
                        {b.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}
                      </Text>
                    </Flex>
                    <Box style={{ minWidth: 0 }}>
                      <Text size="2" weight="bold" style={{ display: 'block' }}>{b.name}</Text>
                      <Text size="1" color="gray" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.role}</Text>
                    </Box>
                  </Flex>
                  <Button size="2" variant="soft" onClick={() => unblock(b.id)}>Unblock</Button>
                </Flex>
              ))
            )}
          </Flex>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
