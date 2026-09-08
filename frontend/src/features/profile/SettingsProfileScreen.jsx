import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { SELF_PROFILE } from '../../data/profileData.js'

// Settings > Profile in Figma is its own simple screen (First Name / Last
// Name / Pronounce as) — distinct from the fuller Edit Profile form reached
// from the profile page's pencil icon, which stays untouched at /profile/edit.
export default function SettingsProfileScreen({ profile, setProfile }) {
  const navigate = useNavigate()
  const [firstName, lastFallback] = SELF_PROFILE.name.split(' ')
  const [firstNameVal, setFirstNameVal] = useState(profile?.firstName || firstName)
  const [lastNameVal, setLastNameVal] = useState(profile?.lastName || lastFallback || '')
  const [pronounceAs, setPronounceAs] = useState(profile?.pronounceAs || '')
  const [saved, setSaved] = useState(false)

  const handleSave = () => {
    setProfile?.((p) => ({ ...p, firstName: firstNameVal.trim() || p?.firstName, lastName: lastNameVal.trim(), pronounceAs: pronounceAs.trim() }))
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
          <Heading size="5">Profile</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="5">
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">First Name</Text>
            <TextField.Root size="3" value={firstNameVal} onChange={(e) => setFirstNameVal(e.target.value)} aria-label="First Name" />
          </Flex>
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Last Name</Text>
            <TextField.Root size="3" value={lastNameVal} onChange={(e) => setLastNameVal(e.target.value)} aria-label="Last Name" />
          </Flex>
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Pronounce as</Text>
            <TextField.Root size="3" value={pronounceAs} onChange={(e) => setPronounceAs(e.target.value)} placeholder="e.g. jee-zahn" aria-label="Pronounce as" />
          </Flex>
          <Button size="3" mt="2" onClick={handleSave}>{saved ? 'Saved!' : 'Save Changes'}</Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
