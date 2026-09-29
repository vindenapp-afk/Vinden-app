import { router } from 'expo-router'
import { Box, Text, IconButton, Switch, Select, Avatar, Button } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import {
  PROFILE_VISIBILITY_FIELDS,
  POSTS_VISIBILITY,
  COMMUNITY_VISIBILITY,
  CONTACT_VISIBILITY,
  DEFAULT_PRIVACY,
} from '../../services/settings'
import { usePrivacySettings, useBlockedUsers } from '../../services/settings.hooks'
import { useConnectionActions } from '../../services/connections.hooks'
import { connectionName } from '../../services/connections'

const cap = (s: string) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

function VisSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <Box gap={2}>
      <Text variant="label">{label}</Text>
      <Select value={value} onValueChange={onChange} options={options.map((o) => ({ value: o, label: cap(o) }))} />
    </Box>
  )
}

function Blocked() {
  const { data: blocked } = useBlockedUsers()
  const { unblock } = useConnectionActions()

  if (blocked.length === 0) return <Text variant="body" color="textMuted">You haven&apos;t blocked anyone.</Text>
  return (
    <Box gap={3}>
      {blocked.map((b: any) => (
        <Box key={b.userId} flexDirection="row" alignItems="center" justifyContent="space-between">
          <Box flexDirection="row" alignItems="center" gap={3} flex={1}>
            <Avatar name={connectionName(b)} size="sm" />
            <Box flex={1}>
              <Text variant="bodyStrong" numberOfLines={1}>{connectionName(b)}</Text>
              {b.headline ? <Text variant="caption" color="textMuted" numberOfLines={1}>{b.headline}</Text> : null}
            </Box>
          </Box>
          <Button size={2} variant="soft" color="neutral" disabled={unblock.isPending} onPress={() => unblock.mutate(b.userId)}>Unblock</Button>
        </Box>
      ))}
    </Box>
  )
}

function Body() {
  const { data, update } = usePrivacySettings()
  const show = { ...DEFAULT_PRIVACY.showOnProfile, ...(data.showOnProfile ?? {}) }
  const set = (patch: Record<string, unknown>) => update.mutate(patch)

  return (
    <Box gap={5}>
      <Box gap={3}>
        <Text variant="title">Show on profile</Text>
        {PROFILE_VISIBILITY_FIELDS.map((f) => (
          <Box key={f.key} flexDirection="row" alignItems="center" justifyContent="space-between">
            <Text variant="bodyStrong">{f.label}</Text>
            <Switch checked={!!(show as any)[f.key]} onValueChange={(v) => set({ showOnProfile: { ...show, [f.key]: v } })} accessibilityLabel={f.label} />
          </Box>
        ))}
      </Box>

      <VisSelect label="Who can see your posts" value={data.postsVisibility ?? 'everyone'} options={POSTS_VISIBILITY} onChange={(v) => set({ postsVisibility: v })} />
      <VisSelect label="Who can see your communities" value={data.communityVisibility ?? 'everyone'} options={COMMUNITY_VISIBILITY} onChange={(v) => set({ communityVisibility: v })} />
      <VisSelect label="Contact info visibility" value={data.contactVisibility ?? 'connections'} options={CONTACT_VISIBILITY} onChange={(v) => set({ contactVisibility: v })} />

      <Box height={1} backgroundColor="border" />

      <Box gap={3}>
        <Text variant="title">Blocked Accounts</Text>
        <QueryBoundary fallback={() => <Text variant="body" color="textMuted">Couldn&apos;t load blocked accounts.</Text>}>
          <Blocked />
        </QueryBoundary>
      </Box>
    </Box>
  )
}

// Port of frontend/src/features/profile/PrivacySettingsScreen.jsx.
export default function PrivacySettingsScreen() {
  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Privacy & Visibility</Text>
      </Box>
      <Box paddingHorizontal={5}>
        <QueryBoundary>
          <Body />
        </QueryBoundary>
      </Box>
    </Box>
  )
}
