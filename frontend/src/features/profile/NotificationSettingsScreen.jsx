import { useNavigate } from 'react-router-dom'
import { Flex, Heading, IconButton } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import ToggleSection from '../../components/ToggleSection.jsx'
import { NOTIFICATION_SECTIONS } from '../../data/settingsData.js'

export default function NotificationSettingsScreen() {
  const navigate = useNavigate()

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Notifications</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="6">
          {NOTIFICATION_SECTIONS.map((section) => (
            <ToggleSection key={section.key} label={section.label} items={section.items} />
          ))}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
