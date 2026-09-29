import { useMemo, useState } from 'react'
import { ScrollView } from 'react-native'
import { Box, Text, Button, TextField, Tag } from '@hatch/ui'
import { ScreenHeader } from '../../components/ScreenHeader'
import { StepProgress } from '../../components/StepProgress'
import { INTERESTS } from '../../data/onboardingData'
import type { StepProps } from './types'

const MIN_INTERESTS = 3

// Port of frontend/src/features/onboarding/InterestsStep.jsx.
export default function InterestsStep({ data, setData, onBack, onNext, total, current = 5 }: StepProps) {
  const [search, setSearch] = useState('')

  const filtered = useMemo(
    () => INTERESTS.filter((i) => i.toLowerCase().includes(search.toLowerCase())),
    [search],
  )

  const toggle = (topic: string) => {
    const interests = data.interests.includes(topic)
      ? data.interests.filter((i) => i !== topic)
      : [...data.interests, topic]
    setData({ ...data, interests })
  }

  const canContinue = data.interests.length >= MIN_INTERESTS

  return (
    <Box flex={1} backgroundColor="bg">
      <ScreenHeader title="" onBack={onBack} />
      <StepProgress total={total} current={current} />
      <Box paddingHorizontal={5} marginBottom={3} gap={1}>
        <Text variant="heading">Tell us about your studies</Text>
        <Text variant="body" color="textMuted">
          Select at least {MIN_INTERESTS} topics to personalize your feed.
        </Text>
      </Box>

      <Box paddingHorizontal={5} marginBottom={3}>
        <TextField size={3} placeholder="Search" value={search} onChangeText={setSearch} />
      </Box>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, flexGrow: 1 }}>
        <Box flexDirection="row" flexWrap="wrap" gap={2}>
          {filtered.map((topic) => (
            <Tag key={topic} selected={data.interests.includes(topic)} onPress={() => toggle(topic)}>
              {topic}
            </Tag>
          ))}
        </Box>
      </ScrollView>

      <Box paddingHorizontal={5} paddingBottom={5} paddingTop={4} gap={2}>
        <Text variant="caption" color="textMuted" style={{ textAlign: 'center' }}>
          {data.interests.length} of {MIN_INTERESTS}+ selected
        </Text>
        <Button size={4} disabled={!canContinue} onPress={onNext}>
          Continue
        </Button>
      </Box>
    </Box>
  )
}
