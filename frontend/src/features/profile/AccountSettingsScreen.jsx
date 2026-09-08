import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button, Select, Separator } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'

const LANGUAGE_OPTIONS = ['English', 'Hindi', 'Kannada', 'Tamil']
const TIMEZONE_OPTIONS = ['GMT+5:30 India Standard Time', 'GMT+0:00 UTC', 'GMT-5:00 Eastern Time']

export default function AccountSettingsScreen() {
  const navigate = useNavigate()
  const [email] = useState('jizan.k@gmail.com')
  const [phone, setPhone] = useState('+91 98765 43210')
  const [language, setLanguage] = useState(LANGUAGE_OPTIONS[0])
  const [timezone, setTimezone] = useState(TIMEZONE_OPTIONS[0])
  const [saved, setSaved] = useState(false)

  const handleSave = () => {
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Account</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Email Address</Text>
            <TextField.Root size="3" value={email} readOnly aria-label="Email Address" style={{ opacity: 0.7 }} />
            <Text size="1" color="gray">Contact support to change your email address.</Text>
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Phone Number</Text>
            <TextField.Root size="3" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Phone Number" />
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Language</Text>
            <Select.Root value={language} onValueChange={setLanguage}>
              <Select.Trigger aria-label="Language" variant="soft" style={{ width: '100%' }} />
              <Select.Content>
                {LANGUAGE_OPTIONS.map((l) => (
                  <Select.Item key={l} value={l}>{l}</Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Flex>

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Time Zone</Text>
            <Select.Root value={timezone} onValueChange={setTimezone}>
              <Select.Trigger aria-label="Time Zone" variant="soft" style={{ width: '100%' }} />
              <Select.Content>
                {TIMEZONE_OPTIONS.map((t) => (
                  <Select.Item key={t} value={t}>{t}</Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Flex>

          <Button size="3" mt="1" onClick={handleSave}>{saved ? 'Saved!' : 'Save Changes'}</Button>

          <Separator size="4" my="2" />

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold" color="red">Deactivate Account</Text>
            <Text size="1" color="gray">Temporarily hide your profile. You can reactivate any time by logging back in.</Text>
            <Button size="3" color="red" variant="soft" onClick={() => navigate('/settings/data-legal')}>Deactivate Account</Button>
          </Flex>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
