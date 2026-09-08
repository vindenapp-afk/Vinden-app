import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Button, Box, Separator } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import { Smartphone } from 'lucide-react'
import PhoneShell from '../../components/PhoneShell.jsx'
import { ACTIVE_SESSIONS } from '../../data/settingsData.js'

export default function SecuritySettingsScreen() {
  const navigate = useNavigate()
  const [sessions, setSessions] = useState(ACTIVE_SESSIONS)
  const [passwordRequested, setPasswordRequested] = useState(false)
  const [twoFactorOn, setTwoFactorOn] = useState(false)
  const [twoFactorRequested, setTwoFactorRequested] = useState(false)

  const logOutSession = (id) => setSessions((prev) => prev.filter((s) => s.id !== id))

  const requestPasswordChange = () => {
    setPasswordRequested(true)
    setTimeout(() => setPasswordRequested(false), 2000)
  }

  const requestTwoFactor = () => {
    setTwoFactorRequested(true)
    setTimeout(() => {
      setTwoFactorRequested(false)
      setTwoFactorOn((v) => !v)
    }, 1200)
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Security & Access</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="6">
          <Flex direction="column" gap="3">
            <Heading size="4">Password</Heading>
            <Button size="3" variant="soft" onClick={requestPasswordChange}>
              {passwordRequested ? 'Sent Request' : 'Change Password'}
            </Button>
          </Flex>

          <Flex direction="column" gap="3">
            <Heading size="4">Two-Factor Authentication</Heading>
            <Text size="2" color="gray">
              {twoFactorOn ? 'Two-factor authentication is on.' : 'Add an extra layer of security to your account.'}
            </Text>
            <Button size="3" variant="soft" color={twoFactorOn ? 'red' : undefined} onClick={requestTwoFactor}>
              {twoFactorRequested ? 'Sent Request' : twoFactorOn ? 'Turn Off 2FA' : 'Enable 2FA'}
            </Button>
          </Flex>

          <Separator size="4" my="1" />

          <Flex direction="column" gap="3">
            <Heading size="4">Active Sessions</Heading>
            {sessions.length === 0 ? (
              <Text size="2" color="gray">No other active sessions.</Text>
            ) : (
              sessions.map((s) => (
                <Flex key={s.id} align="center" justify="between">
                  <Flex align="center" gap="3">
                    <Smartphone size={18} style={{ color: 'var(--gray-10)' }} />
                    <Box>
                      <Text size="2" weight="bold" style={{ display: 'block' }}>{s.device}</Text>
                      <Text size="1" color="gray">{s.location}</Text>
                    </Box>
                  </Flex>
                  <Button size="2" variant="soft" color="red" onClick={() => logOutSession(s.id)}>Log Out</Button>
                </Flex>
              ))
            )}
          </Flex>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
