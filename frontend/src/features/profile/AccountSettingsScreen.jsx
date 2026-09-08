import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button, Separator, Box } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import QueryBoundary from '../../components/QueryBoundary.jsx'
import { useAccountSettings } from '../../services/settings.hooks.js'

function Form() {
  const { data, update } = useAccountSettings()
  const [mobile, setMobile] = useState(data.mobile ?? '')
  const [countryCode, setCountryCode] = useState(data.countryCode ?? '')
  const [displayLanguage, setDisplayLanguage] = useState(data.displayLanguage ?? '')
  const [location, setLocation] = useState(data.location ?? '')
  const [saved, setSaved] = useState(false)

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
    <Flex direction="column" gap="5">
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

      <Button size="3" mt="1" disabled={update.isPending} onClick={save}>
        {saved ? 'Saved!' : update.isPending ? 'Saving…' : 'Save Changes'}
      </Button>
    </Flex>
  )
}

export default function AccountSettingsScreen() {
  const navigate = useNavigate()
  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Account</Heading>
        </Flex>

        <Box px="5">
          <QueryBoundary>
            <Form />
          </QueryBoundary>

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
