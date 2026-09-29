import { useState } from 'react'
import { router } from 'expo-router'
import { Box, Text, IconButton, TextField, Button } from '@hatch/ui'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useAccountSettings } from '../../services/settings.hooks'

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
      { onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000) } },
    )
  }

  return (
    <Box gap={5}>
      <Box gap={2}>
        <Text variant="label">Email Address</Text>
        <TextField size={3} value={data.email ?? ''} editable={false} />
        <Text variant="caption" color="textMuted">Your email can&apos;t be changed here.</Text>
      </Box>

      <Box flexDirection="row" gap={3}>
        <Box style={{ width: 96 }} gap={2}>
          <Text variant="label">Code</Text>
          <TextField size={3} value={countryCode} maxLength={8} onChangeText={setCountryCode} placeholder="+91" />
        </Box>
        <Box flex={1} gap={2}>
          <Text variant="label">Phone Number</Text>
          <TextField size={3} value={mobile} maxLength={20} onChangeText={setMobile} />
        </Box>
      </Box>

      <Box gap={2}>
        <Text variant="label">Display Language</Text>
        <TextField size={3} value={displayLanguage} maxLength={40} onChangeText={setDisplayLanguage} placeholder="English" />
      </Box>

      <Box gap={2}>
        <Text variant="label">Location</Text>
        <TextField size={3} value={location} maxLength={255} onChangeText={setLocation} />
      </Box>

      <Button size={4} disabled={update.isPending} onPress={save}>
        {saved ? 'Saved!' : update.isPending ? 'Saving…' : 'Save Changes'}
      </Button>
    </Box>
  )
}

// Port of frontend/src/features/profile/AccountSettingsScreen.jsx.
export default function AccountSettingsScreen() {
  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" gap={3} paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
        <Text variant="heading">Account</Text>
      </Box>

      <Box paddingHorizontal={5} gap={5}>
        <QueryBoundary>
          <Form />
        </QueryBoundary>

        <Box height={1} backgroundColor="border" />

        <Box gap={2}>
          <Text variant="bodyStrong" color="dangerText">Delete account</Text>
          <Text variant="caption" color="textMuted">Remove your profile, posts and connections after a 30-day grace period.</Text>
          <Button size={3} color="error" variant="soft" onPress={() => router.push('/settings/data-legal')}>
            Manage in Data & Legal
          </Button>
        </Box>
      </Box>
    </Box>
  )
}
