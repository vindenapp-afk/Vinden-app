import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Select, Box, Button, Separator, Switch } from '@radix-ui/themes'
import { ArrowLeftIcon, PersonIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import {
  PROFILE_VISIBILITY_FIELDS,
  POSTS_VISIBILITY,
  COMMUNITY_VISIBILITY,
  CONTACT_VISIBILITY,
  DEFAULT_PRIVACY,
} from '../../services/settings.js'
import { usePrivacySettings, useBlockedUsers } from '../../services/settings.hooks.js'
import { useConnectionActions } from '../../services/connections.hooks.js'
import { connectionName } from '../../services/connections.js'
import { avatarColorFor } from '../../services/feed.js'

const cap = (s) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

function VisSelect({ label, value, options, onChange }) {
  return (
    <Flex direction="column" gap="2">
      <Text size="2" weight="bold">{label}</Text>
      <Select.Root value={value} onValueChange={onChange}>
        <Select.Trigger aria-label={label} variant="soft" style={{ width: '100%' }} />
        <Select.Content>
          {options.map((o) => <Select.Item key={o} value={o}>{cap(o)}</Select.Item>)}
        </Select.Content>
      </Select.Root>
    </Flex>
  )
}

function Blocked() {
  const { data: blocked } = useBlockedUsers()
  const { unblock } = useConnectionActions()

  if (blocked.length === 0) return <Text size="2" color="gray">You haven&apos;t blocked anyone.</Text>
  return (
    <>
      {blocked.map((b) => (
        <Flex key={b.userId} align="center" justify="between">
          <Flex align="center" gap="3" style={{ minWidth: 0 }}>
            <Flex align="center" justify="center" style={{ width: 36, height: 36, borderRadius: '50%', background: avatarColorFor(b.userId), flexShrink: 0 }}>
              <PersonIcon width="16" height="16" style={{ color: 'white' }} />
            </Flex>
            <Box style={{ minWidth: 0 }}>
              <Text size="2" weight="bold" style={{ display: 'block' }}>{connectionName(b)}</Text>
              {b.headline && <Text size="1" color="gray" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.headline}</Text>}
            </Box>
          </Flex>
          <Button size="2" variant="soft" disabled={unblock.isPending} onClick={() => unblock.mutate(b.userId)}>Unblock</Button>
        </Flex>
      ))}
    </>
  )
}

function Body() {
  const { data, update } = usePrivacySettings()
  const show = { ...DEFAULT_PRIVACY.showOnProfile, ...(data.showOnProfile ?? {}) }
  const set = (patch) => update.mutate(patch)

  return (
    <Flex direction="column" gap="5">
      <Flex direction="column" gap="3">
        <Heading size="4">Show on profile</Heading>
        {PROFILE_VISIBILITY_FIELDS.map((f) => (
          <Flex key={f.key} align="center" justify="between">
            <Text size="2" weight="medium">{f.label}</Text>
            <Switch
              checked={!!show[f.key]}
              onCheckedChange={(v) => set({ showOnProfile: { ...show, [f.key]: v } })}
              aria-label={f.label}
            />
          </Flex>
        ))}
      </Flex>

      <VisSelect label="Who can see your posts" value={data.postsVisibility ?? 'everyone'} options={POSTS_VISIBILITY} onChange={(v) => set({ postsVisibility: v })} />
      <VisSelect label="Who can see your communities" value={data.communityVisibility ?? 'everyone'} options={COMMUNITY_VISIBILITY} onChange={(v) => set({ communityVisibility: v })} />
      <VisSelect label="Contact info visibility" value={data.contactVisibility ?? 'connections'} options={CONTACT_VISIBILITY} onChange={(v) => set({ contactVisibility: v })} />

      <Separator size="4" my="1" />

      <Flex direction="column" gap="3">
        <Heading size="4">Blocked Accounts</Heading>
        <QueryBoundary fallback={() => <Text size="2" color="gray">Couldn&apos;t load blocked accounts.</Text>}>
          <Blocked />
        </QueryBoundary>
      </Flex>
    </Flex>
  )
}

export default function PrivacySettingsScreen() {
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Privacy &amp; Visibility</Heading>
        </Flex>
        <Box px="5">
          <QueryBoundary>
            <Body />
          </QueryBoundary>
        </Box>
      </Flex>
    </PhoneShell>
  )
}
