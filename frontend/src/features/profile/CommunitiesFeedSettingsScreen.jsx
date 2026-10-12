import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flex, Text, Heading, IconButton, Separator, Button } from '@radix-ui/themes'
import { ArrowLeftIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Chip from '../../components/Chip.jsx'
import ToggleSection from '../../components/ToggleSection.jsx'
import { JOURNEY_POINT_OPTIONS, INTEREST_OPTIONS, FEED_ALGORITHM_ITEMS } from '../../data/settingsData.js'

export default function CommunitiesFeedSettingsScreen() {
  const navigate = useNavigate()
  const [journeyPoint, setJourneyPoint] = useState(JOURNEY_POINT_OPTIONS[0])
  const [interests, setInterests] = useState(INTEREST_OPTIONS.slice(0, 3))
  const [saved, setSaved] = useState(false)

  const toggleInterest = (i) => setInterests((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]))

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
              {INTEREST_OPTIONS.map((o) => (
                <Chip key={o} label={o} selected={interests.includes(o)} onClick={() => toggleInterest(o)} />
              ))}
            </Flex>
          </Flex>

          <Separator size="4" my="1" />

          <ToggleSection label="Feed Algorithm" items={FEED_ALGORITHM_ITEMS} />

          <Text size="1" color="gray">
            These control which posts and suggestions surface in your Home feed — turning an item off means it&apos;s weighted less, not hidden entirely.
          </Text>

          <Button size="3" mt="1" onClick={handleSave}>{saved ? 'Saved!' : 'Save Changes'}</Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
