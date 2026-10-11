import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Box, Button } from '@radix-ui/themes'
import { ArrowLeftIcon, ChevronRightIcon, Pencil1Icon } from '@radix-ui/react-icons'
import { Building2, User, ShieldCheck, Bell, Lock, FileText } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'

// Only the settings screens that are actually wired to the API. The mock-only
// ones (Integrations / Billing / Campus Rep / Communities-Feed / Advanced /
// the separate SettingsProfile screen) are hidden until they have a backend —
// their routes still exist so a stale deep link doesn't 404.
const SETTINGS_ITEMS = [
  { label: 'Edit profile', icon: Pencil1Icon, path: '/profile/edit' },
  { label: 'Account', icon: User, path: '/settings/account' },
  { label: 'Privacy & Visibility', icon: ShieldCheck, path: '/settings/privacy' },
  { label: 'Notifications', icon: Bell, path: '/settings/notifications' },
  { label: 'Security & Access', icon: Lock, path: '/settings/security' },
  { label: 'Your company', icon: Building2, path: '/company/new' },
  { label: 'Data & Legal', icon: FileText, path: '/settings/data-legal' },
]

export default function SettingsScreen() {
  const navigate = useNavigate()
  const { signOut } = useAuth()

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Settings</Heading>
        </Flex>

        <Flex direction="column" px="5">
          {SETTINGS_ITEMS.map(({ label, icon: Icon, path }) => (
            <Flex
              key={label}
              align="center"
              justify="between"
              py="4"
              className="tap-target"
              onClick={() => navigate(path)}
              style={{ borderBottom: '1px solid var(--gray-4)' }}
            >
              <Flex align="center" gap="3">
                <Icon size={18} style={{ color: 'var(--gray-10)' }} />
                <Text size="2" weight="medium">{label}</Text>
              </Flex>
              <ChevronRightIcon style={{ color: 'var(--gray-8)' }} />
            </Flex>
          ))}
        </Flex>
        <Box height="8" />
        <Box px="4"><Button variant="soft" color="red" radius="full" style={{ width: '100%' }} onClick={signOut}>Sign out</Button></Box>
      </Flex>
    </PhoneShell>
  )
}
