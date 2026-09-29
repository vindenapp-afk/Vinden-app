import { useState, useMemo } from 'react'
import { Flex, Text, Button, TextField } from '@radix-ui/themes'
import { MagnifyingGlassIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import ScreenHeader from '../../components/ScreenHeader.jsx'
import StepProgress from '../../components/StepProgress.jsx'
import Chip from '../../components/Chip.jsx'
import { INTERESTS } from '../../data/mockData.js'

const MIN_INTERESTS = 3

export default function InterestsStep({ data, setData, onBack, onNext, onSkip, total, current }) {
  const [search, setSearch] = useState('')

  const filtered = useMemo(
    () => INTERESTS.filter((i) => i.toLowerCase().includes(search.toLowerCase())),
    [search],
  )

  const toggle = (topic) => {
    const interests = data.interests.includes(topic)
      ? data.interests.filter((i) => i !== topic)
      : [...data.interests, topic]
    setData({ ...data, interests })
  }

  const canContinue = data.interests.length >= MIN_INTERESTS

  return (
    <PhoneShell>
      <ScreenHeader title="" onBack={onBack} onSkip={onSkip} />
      <StepProgress total={total} current={current} />
      <Flex direction="column" gap="1" px="5" mb="3">
        <Text size="5" weight="bold">Tell us about your studies</Text>
        <Text size="2" color="gray">
          Select at least {MIN_INTERESTS} topics to personalize your feed.
        </Text>
      </Flex>

      <Flex px="5" mb="3">
        <TextField.Root size="3" placeholder="Search" style={{ width: '100%' }} value={search} onChange={(e) => setSearch(e.target.value)}>
          <TextField.Slot>
            <MagnifyingGlassIcon />
          </TextField.Slot>
        </TextField.Root>
      </Flex>

      <Flex gap="2" wrap="wrap" px="5" flexGrow="1" className="no-scrollbar" style={{ overflowY: 'auto', alignContent: 'flex-start' }}>
        {filtered.map((topic) => (
          <Chip key={topic} label={topic} selected={data.interests.includes(topic)} onClick={() => toggle(topic)} />
        ))}
      </Flex>

      <Flex px="5" pb="5" pt="4" direction="column" gap="2">
        <Text size="1" color="gray" align="center">{data.interests.length} of {MIN_INTERESTS}+ selected</Text>
        <Button size="3" style={{ width: '100%' }} disabled={!canContinue} onClick={onNext}>
          Continue
        </Button>
      </Flex>
    </PhoneShell>
  )
}
