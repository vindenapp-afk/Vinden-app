import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Separator, Button } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import { useInterestsSettings } from '@hatch/api/settings.hooks'
import { JOURNEY_POINT_OPTIONS, INTEREST_OPTIONS } from '../../data/settingsData.js'

export default function CommunitiesFeedSettingsScreen() {
  const navigate = useNavigate()
  const settings = useInterestsSettings()
  const [journeyPoint, setJourneyPoint] = useState(settings.data.journeyPoint || '')
  const [interests, setInterests] = useState(settings.data.topics || [])
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const toggleInterest = (i) => setInterests((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]))

  const handleSave = async () => {
    if (saving) return
    setSaving(true)
    setSaved(false)
    setError('')
    try {
      await settings.setTopics.mutateAsync(interests)
      if (journeyPoint) await settings.setJourney.mutateAsync(journeyPoint)
      setSaved(true)
    } catch (e) { setError(e.message || 'Could not save your preferences. Please try again.') }
    finally { setSaving(false) }
  }

  return (
    <PhoneShell>
      <Flex direction="column" pb="6">
        <Flex align="center" gap="3" px="5" py="3" flexShrink="0">
          <IconButton variant="ghost" color="gray" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeftIcon width="20" height="20" />
          </IconButton>
          <Heading size="5">Communities & Feed</Heading>
        </Flex>

        <Flex direction="column" px="5" gap="6">
          <Flex direction="column" gap="3">
            <Heading as="h2" size="4">Your Journey Point</Heading>
            <Flex gap="2" wrap="wrap">
              {JOURNEY_POINT_OPTIONS.map((o) => (
                <Chip key={o} label={o} selected={journeyPoint === o} onClick={() => setJourneyPoint(o)} />
              ))}
            </Flex>
          </Flex>

          <Flex direction="column" gap="3">
            <Heading as="h2" size="4">Interests</Heading>
            <Flex gap="2" wrap="wrap">
              {[...new Set([...INTEREST_OPTIONS, ...interests])].map((o) => (
                <Chip key={o} label={o} selected={interests.includes(o)} onClick={() => toggleInterest(o)} />
              ))}
            </Flex>
          </Flex>

          <Separator size="4" my="1" />

          {error && <Text role="alert" color="red">{error}</Text>}
          {saved && <Text role="status">Preferences saved.</Text>}
          <Button size="3" mt="1" disabled={saving} onClick={handleSave}>{saving ? 'Saving?' : 'Save Changes'}</Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
