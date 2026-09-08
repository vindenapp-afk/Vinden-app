import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box } from '@radix-ui/themes'
import { ArrowLeftIcon, LinkedInLogoIcon, GitHubLogoIcon, FigmaLogoIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { LINKED_ACCOUNTS } from '../../data/settingsData.js'

const ICONS = { linkedin: LinkedInLogoIcon, github: GitHubLogoIcon, figma: FigmaLogoIcon }

export default function IntegrationsSettingsScreen() {
  const navigate = useNavigate()
  const [connected, setConnected] = useState({ linkedin: true, github: false, figma: false })

  const toggle = (key) => setConnected((prev) => ({ ...prev, [key]: !prev[key] }))

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Integrations</Heading>
        </Flex>

        <Flex direction="column" px="5">
          {LINKED_ACCOUNTS.map(({ key, label }) => {
            const Icon = ICONS[key]
            const isConnected = connected[key]
            return (
              <Flex key={key} align="center" justify="between" py="4" style={{ borderBottom: '1px solid var(--gray-4)' }}>
                <Flex align="center" gap="3">
                  <Icon width="20" height="20" style={{ color: 'var(--gray-11)' }} />
                  <Box>
                    <Text size="2" weight="bold" style={{ display: 'block' }}>{label}</Text>
                    <Text size="1" color="gray">{isConnected ? 'Connected' : 'Not connected'}</Text>
                  </Box>
                </Flex>
                <Button size="2" variant={isConnected ? 'soft' : 'solid'} color={isConnected ? 'red' : undefined} onClick={() => toggle(key)}>
                  {isConnected ? 'Disconnect' : 'Connect'}
                </Button>
              </Flex>
            )
          })}
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
