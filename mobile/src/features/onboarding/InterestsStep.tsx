import { useMemo, useState } from 'react'
import { View } from 'react-native'
import { Text } from '@hatch/ui'
import { OnbScreen, Chip, ChipWrap, SearchGlyph, ONB } from './onbUi'
import { PillField } from '../auth/PillField'
import { INTERESTS } from '../../data/onboardingData'
import type { StepProps } from './types'

const MIN_INTERESTS = 3

/**
 * Figma: Onboarding/Student/Select your Interests (3).png — the topic picker.
 * The frame's heading is a copy of the Student form's ("Tell us about your
 * studies"); it reads "Select your interests" here.
 */
export default function InterestsStep({ data, setData, onBack, onNext, onSkip, total }: StepProps) {
  const [search, setSearch] = useState('')
  const filtered = useMemo(() => INTERESTS.filter((i) => i.toLowerCase().includes(search.trim().toLowerCase())), [search])

  const toggle = (topic: string) => {
    const interests = data.interests.includes(topic) ? data.interests.filter((i) => i !== topic) : [...data.interests, topic]
    setData({ ...data, interests })
  }

  return (
    <OnbScreen
      title="Tell us about yourself"
      onBack={onBack}
      onSkip={onSkip ?? onNext}
      current={3}
      total={total}
      contentTop={23}
      cta={{ label: 'Continue', disabled: data.interests.length < MIN_INTERESTS, onPress: onNext }}
    >
      <Text style={{ fontSize: 19.3, lineHeight: 28, fontFamily: 'Graphik-Semibold', color: ONB.dark }}>Select your interests</Text>
      <Text style={{ fontSize: 12, lineHeight: 16, color: ONB.dark, marginTop: 5 }}>Select at least {MIN_INTERESTS} topics to personalize your feed.</Text>

      <View style={{ marginTop: 12 }}>
        <PillField placeholder="Search" accessibilityLabel="Search interests" value={search} onChangeText={setSearch} leading={<SearchGlyph />} />
      </View>
      <View style={{ marginTop: 24.5 }}>
        <ChipWrap>
          {filtered.map((topic) => (
            <Chip key={topic} label={topic} selected={data.interests.includes(topic)} onPress={() => toggle(topic)} />
          ))}
        </ChipWrap>
      </View>
    </OnbScreen>
  )
}
