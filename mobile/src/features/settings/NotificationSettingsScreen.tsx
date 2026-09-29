import { router } from 'expo-router'
import { Box, Text, IconButton, Switch } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { NOTIFICATION_TOGGLES } from '../../services/settings'
import { useNotificationSettings } from '../../services/settings.hooks'

function Row({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={3}>
      <Box flex={1}>
        <Text variant="bodyStrong">{label}</Text>
        {hint ? <Text variant="caption" color="textMuted">{hint}</Text> : null}
      </Box>
      <Switch checked={checked} disabled={disabled} onValueChange={onChange} accessibilityLabel={label} />
    </Box>
  )
}

function Toggles() {
  const { data, update } = useNotificationSettings()
  const set = (patch: Record<string, unknown>) => update.mutate(patch)
  const allOff = data.allEnabled === false

  return (
    <Box gap={5}>
      <Row label="All notifications" hint="Master switch" checked={data.allEnabled !== false} onChange={(v) => set({ allEnabled: v })} />
      {NOTIFICATION_TOGGLES.map((t) => (
        <Row key={t.key} label={t.label} hint={t.hint} checked={!allOff && !!data[t.key]} disabled={allOff} onChange={(v) => set({ [t.key]: v })} />
      ))}
    </Box>
  )
}

// Port of frontend/src/features/profile/NotificationSettingsScreen.jsx.
export default function NotificationSettingsScreen() {
  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Notifications</Text>
      </Box>
      <Box paddingHorizontal={5}>
        <QueryBoundary>
          <Toggles />
        </QueryBoundary>
      </Box>
    </Box>
  )
}
