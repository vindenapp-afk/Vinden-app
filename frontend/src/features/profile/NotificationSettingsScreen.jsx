import { Flex, Text, Switch, Box } from '@radix-ui/themes'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import SettingsHeader from '../../components/SettingsHeader.jsx'
import { NOTIFICATION_TOGGLES } from '../../services/settings.js'
import { useNotificationSettings } from '../../services/settings.hooks.js'

function Row({ label, hint, checked, onChange, disabled }) {
  return (
    <Flex align="center" justify="between" gap="3">
      <Box style={{ minWidth: 0 }}>
        <Text size="2" weight="medium" style={{ display: 'block' }}>{label}</Text>
        {hint && <Text size="1" color="gray">{hint}</Text>}
      </Box>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={label} />
    </Flex>
  )
}

function Toggles() {
  const { data, update } = useNotificationSettings()
  const set = (patch) => update.mutate(patch)
  const allOff = data.allEnabled === false

  return (
    <Flex direction="column" gap="5">
      <Row
        label="All notifications"
        hint="Master switch"
        checked={data.allEnabled !== false}
        onChange={(v) => set({ allEnabled: v })}
      />
      {NOTIFICATION_TOGGLES.map((t) => (
        <Row
          key={t.key}
          label={t.label}
          hint={t.hint}
          checked={!allOff && !!data[t.key]}
          disabled={allOff}
          onChange={(v) => set({ [t.key]: v })}
        />
      ))}
    </Flex>
  )
}

export default function NotificationSettingsScreen() {
  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <SettingsHeader title="Notifications" />
        <Box px="4" pt="5" className="settings-reference-fields">
          <QueryBoundary>
            <Toggles />
          </QueryBoundary>
        </Box>
      </Flex>
    </PhoneShell>
  )
}
