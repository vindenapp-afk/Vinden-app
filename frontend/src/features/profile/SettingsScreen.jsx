import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Box } from '@radix-ui/themes'
import { ArrowLeftIcon, ChevronRightIcon } from '@radix-ui/react-icons'
import { Building2, User, ShieldCheck, Bell, Plug, Users, Lock, GraduationCap, FileText, CreditCard, Settings2 } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'

const SETTINGS_ITEMS = [
  { label: 'Company', icon: Building2, path: '/company/netskope' },
  { label: 'Account', icon: User, path: '/settings/account' },
  { label: 'Profile', icon: User, path: '/settings/profile' },
  { label: 'Privacy & Visibility', icon: ShieldCheck, path: '/settings/privacy' },
  { label: 'Notifications', icon: Bell, path: '/settings/notifications' },
  { label: 'Integrations', icon: Plug, path: '/settings/integrations' },
  { label: 'Communities & Feed', icon: Users, path: '/settings/communities-feed' },
  { label: 'Security & Access', icon: Lock, path: '/settings/security' },
  { label: 'Campus Representative', icon: GraduationCap, path: '/settings/campus-representative' },
  { label: 'Data & Legal', icon: FileText, path: '/settings/data-legal' },
  { label: 'Billing & Payments', icon: CreditCard, path: '/settings/billing' },
  { label: 'Advanced', icon: Settings2, path: '/settings/advanced' },
]

export default function SettingsScreen() {
  const navigate = useNavigate()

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
      </Flex>
    </PhoneShell>
  )
}
