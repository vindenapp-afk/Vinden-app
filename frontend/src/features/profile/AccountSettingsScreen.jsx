import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, TextField, Button, Separator, Box } from '@radix-ui/themes'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import SettingsHeader from '../../components/SettingsHeader.jsx'
import { useAccountSettings } from '../../services/settings.hooks.js'

function Form() {
  const { data, update } = useAccountSettings()
  const [mobile, setMobile] = useState(data.mobile ?? '')
  const [countryCode, setCountryCode] = useState(data.countryCode ?? '')
  const [displayLanguage, setDisplayLanguage] = useState(data.displayLanguage ?? '')
  const [location, setLocation] = useState(data.location ?? '')
  const [saved, setSaved] = useState(false)
  const dirty = mobile !== (data.mobile ?? '') || countryCode !== (data.countryCode ?? '') || displayLanguage !== (data.displayLanguage ?? '') || location !== (data.location ?? '')

  const save = () => {
    update.mutate(
      {
        mobile: mobile.trim() || null,
        countryCode: countryCode.trim() || null,
        displayLanguage: displayLanguage.trim() || null,
        location: location.trim() || null,
      },
      {
        onSuccess: () => {
          setSaved(true)
          setTimeout(() => setSaved(false), 2000)
        },
      },
    )
  }

  return (
    <>
    <SettingsHeader title="Account"><Button size="2" radius="full" disabled={!dirty || update.isPending} onClick={save}>{saved ? 'Saved!' : update.isPending ? 'Saving…' : 'Update'}</Button></SettingsHeader>
    <Flex direction="column" gap="5" px="4" pt="5" className="settings-reference-fields">
      <Flex direction="column" gap="2">
        <Text size="2" weight="bold">Email Address</Text>
        <TextField.Root size="3" value={data.email ?? ''} readOnly aria-label="Email Address" style={{ opacity: 0.7 }} />
        <Text size="1" color="gray">Your email can&apos;t be changed here.</Text>
      </Flex>

      <Flex gap="3">
        <Flex direction="column" gap="2" style={{ width: 96 }}>
          <Text size="2" weight="bold">Code</Text>
          <TextField.Root size="3" value={countryCode} maxLength={8} onChange={(e) => setCountryCode(e.target.value)} placeholder="+91" aria-label="Country code" />
        </Flex>
        <Flex direction="column" gap="2" style={{ flex: 1 }}>
          <Text size="2" weight="bold">Phone Number</Text>
          <TextField.Root size="3" value={mobile} maxLength={20} onChange={(e) => setMobile(e.target.value)} aria-label="Phone Number" />
        </Flex>
      </Flex>

      <Flex direction="column" gap="2">
        <Text size="2" weight="bold">Display Language</Text>
        <TextField.Root size="3" value={displayLanguage} maxLength={40} onChange={(e) => setDisplayLanguage(e.target.value)} placeholder="English" aria-label="Display Language" />
      </Flex>

      <Flex direction="column" gap="2">
        <Text size="2" weight="bold">Location</Text>
        <TextField.Root size="3" value={location} maxLength={255} onChange={(e) => setLocation(e.target.value)} aria-label="Location" />
      </Flex>

    </Flex>
    </>
  )
}

export default function AccountSettingsScreen() {
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
          <QueryBoundary>
            <Form />
          </QueryBoundary>
        <Box px="4">
          <Separator size="4" my="4" />

          <Flex direction="column" gap="2">
            <Text size="2" weight="bold" color="red">Delete account</Text>
            <Text size="1" color="gray">Remove your profile, posts and connections after a 30-day grace period.</Text>
            <Button size="3" color="red" variant="soft" onClick={() => navigate('/settings/data-legal')}>
              Manage in Data &amp; Legal
            </Button>
          </Flex>
        </Box>
      </Flex>
    </PhoneShell>
  )
}
