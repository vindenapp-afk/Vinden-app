import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, TextField, Button } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import { useProfileMutations } from '../../services/profile.hooks.js'

// Settings > Profile in Figma is its own simple screen (First Name / Last
// Name) — distinct from the fuller Edit Profile form reached from the profile
// page's pencil icon, which stays untouched at /profile/edit. Both save through
// the same PATCH /profiles/me mutation and refresh the signed-in user.
export default function SettingsProfileScreen() {
  const navigate = useNavigate()
  const { user, refresh } = useAuth()
  const { update } = useProfileMutations(user?.username ?? undefined)
  const [firstName, setFirstName] = useState(user?.firstName ?? '')
  const [lastName, setLastName] = useState(user?.lastName ?? '')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const savedTimer = useRef(null)
  useEffect(() => () => clearTimeout(savedTimer.current), [])

  const edit = (setter) => (e) => { setter(e.target.value); setError(''); setSaved(false) }

  const handleSave = () => {
    const first = firstName.trim()
    if (!first) { setError('Enter your first name.'); setSaved(false); return }
    setError('')
    setSaved(false)
    update.mutate(
      { firstName: first, lastName: lastName.trim() },
      {
        onSuccess: async () => {
          await refresh().catch(() => {})
          setSaved(true)
          clearTimeout(savedTimer.current)
          savedTimer.current = setTimeout(() => setSaved(false), 2000)
        },
        onError: (err) => setError(err?.message || 'Could not save your profile. Please try again.'),
      },
    )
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
            <TextField.Root size="3" value={firstName} maxLength={100} onChange={edit(setFirstName)} aria-label="First Name" />
          </Flex>
          <Flex direction="column" gap="2">
            <Text size="2" weight="bold">Last Name</Text>
            <TextField.Root size="3" value={lastName} maxLength={100} onChange={edit(setLastName)} aria-label="Last Name" />
          </Flex>
          {error && <Text color="red" size="2" role="alert">{error}</Text>}
          {saved && <Text color="green" size="2" role="status">Profile saved.</Text>}
          <Button size="3" mt="2" disabled={update.isPending} onClick={handleSave}>
            {update.isPending ? 'Saving…' : saved ? 'Saved!' : 'Save Changes'}
          </Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
