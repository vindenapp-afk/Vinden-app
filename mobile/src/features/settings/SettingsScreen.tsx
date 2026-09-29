import { Pressable } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, IconButton, Icon, type IconName } from '@hatch/ui'
import { useAuth } from '../../state/AuthProvider'

// Port of frontend/src/features/profile/SettingsScreen.jsx — only the
// API-backed entries (same trimming the web app already does; Integrations /
// Billing / Campus Rep have no backend). "Your company" (M6) is wired in.
const SETTINGS_ITEMS: { label: string; icon: IconName; path: string }[] = [
  { label: 'Edit profile', icon: 'edit', path: '/profile/edit' },
  { label: 'Account', icon: 'user', path: '/settings/account' },
  { label: 'Your company', icon: 'home', path: '/company/new' },
  { label: 'Privacy & Visibility', icon: 'lock', path: '/settings/privacy' },
  { label: 'Notifications', icon: 'bell', path: '/settings/notifications' },
  { label: 'Data & Legal', icon: 'settings', path: '/settings/data-legal' },
]

export default function SettingsScreen() {
  const { signOut } = useAuth()

  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Settings</Text>
      </Box>

      <Box paddingHorizontal={5}>
        {SETTINGS_ITEMS.map(({ label, icon, path }) => (
          <Pressable key={label} onPress={() => router.push(path as any)}>
            <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingVertical={4} borderBottomWidth={1} style={{ borderColor: 'rgba(0,0,0,0.08)' }}>
              <Box flexDirection="row" alignItems="center" gap={3}>
                <Icon name={icon} size="md" color="textMuted" />
                <Text variant="bodyStrong">{label}</Text>
              </Box>
              <Icon name="chevronRight" size="sm" color="textSubtle" />
            </Box>
          </Pressable>
        ))}

        <Pressable onPress={signOut}>
          <Box paddingVertical={4}>
            <Text variant="bodyStrong" color="dangerText">Sign out</Text>
          </Box>
        </Pressable>
      </Box>
    </Box>
  )
}
