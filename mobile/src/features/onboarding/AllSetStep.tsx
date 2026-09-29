import { Image } from 'react-native'
import { Box, Text, Button } from '@hatch/ui'
import { ScreenHeader } from '../../components/ScreenHeader'
import { StepProgress } from '../../components/StepProgress'

// Port of frontend/src/features/onboarding/AllSetStep.jsx — using the real
// Figma illustration (downloaded this session from the "You're all set!"
// frame) instead of the web version's hand-drawn SVG approximation.
export default function AllSetStep({ onBack, onFinish }: { onBack?: () => void; onFinish: () => void }) {
  return (
    <Box flex={1} backgroundColor="bg">
      <ScreenHeader title="You're all set!" onBack={onBack} />
      <StepProgress total={5} current={5} />
      <Box flex={1} alignItems="center" justifyContent="center" paddingHorizontal={6} gap={6}>
        <Box
          width={280}
          height={280}
          borderRadius="full"
          alignItems="center"
          justifyContent="center"
          overflow="hidden"
          style={{ backgroundColor: 'rgba(0,68,255,0.12)' }}
        >
          {/* eslint-disable-next-line @typescript-eslint/no-require-imports */}
          <Image source={require('../../../assets/onboarding/all-set-illustration.png')} style={{ width: 220, height: 220 }} resizeMode="cover" />
        </Box>
        <Box gap={3}>
          <Text variant="heading" style={{ textAlign: 'center' }}>
            Welcome to Your New Beginning
          </Text>
          <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
            Start exploring communities, events, and opportunities made just for you. Hatch your journey now.
          </Text>
        </Box>
      </Box>
      <Box paddingHorizontal={5} paddingBottom={5}>
        <Button size={4} onPress={onFinish}>
          Let&apos;s start
        </Button>
      </Box>
    </Box>
  )
}
