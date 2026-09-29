import { ScrollView } from 'react-native'
import { Box, Text, Button, Card, Icon } from '@hatch/ui'
import { ScreenHeader } from '../../components/ScreenHeader'
import { ONBOARDING_COMMUNITIES } from '../../data/onboardingData'
import type { StepProps } from './types'

// Port of frontend/src/features/onboarding/JoinCommunitiesStep.jsx. Note:
// selections here use the mock community catalog (not real UUIDs), so
// AuthProvider.finishOnboarding's UUID check drops them before POSTing —
// same (cosmetic-for-now) limitation as the web app; see onboardingData.ts.
export default function JoinCommunitiesStep({ data, setData, onBack, onNext, onSkip }: StepProps) {
  const toggle = (id: string) => {
    const joined = data.communities.includes(id)
      ? data.communities.filter((c) => c !== id)
      : [...data.communities, id]
    setData({ ...data, communities: joined })
  }

  return (
    <Box flex={1} backgroundColor="bg">
      <ScreenHeader title="Join communities" onBack={onBack} onSkip={onSkip} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, gap: 16 }}>
        {ONBOARDING_COMMUNITIES.map((c) => {
          const joined = data.communities.includes(c.id)
          return (
            <Card key={c.id} variant="surface" insetContent>
              <Box height={88} style={{ backgroundColor: c.color }} />
              <Box gap={2} padding={3}>
                <Text variant="bodyStrong">{c.name}</Text>
                <Text variant="body" color="textMuted">{c.description}</Text>
                <Box flexDirection="row" alignItems="center" gap={2}>
                  <Icon name="user" size="sm" color="textMuted" />
                  <Text variant="caption" color="textMuted">{c.members}</Text>
                </Box>
                <Button size={2} variant={joined ? 'soft' : 'solid'} color={joined ? 'neutral' : 'accent'} onPress={() => toggle(c.id)}>
                  {joined ? 'Joined' : 'Join Community'}
                </Button>
              </Box>
            </Card>
          )
        })}
      </ScrollView>
      <Box paddingHorizontal={5} paddingBottom={5} paddingTop={3}>
        <Button size={4} onPress={onNext}>
          Continue
        </Button>
      </Box>
    </Box>
  )
}
