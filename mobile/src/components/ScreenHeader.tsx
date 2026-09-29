import { Pressable } from 'react-native'
import { Box, Text, IconButton } from '@hatch/ui'

// Back arrow + title row, with an optional trailing "Skip" action — ported
// from frontend/src/components/ScreenHeader.jsx, matching the header used on
// every onboarding + auth step frame in Figma.
export function ScreenHeader({
  title,
  onBack,
  onSkip,
  skipLabel = 'Skip',
}: {
  title: string
  onBack?: () => void
  onSkip?: () => void
  skipLabel?: string
}) {
  return (
    <Box flexDirection="row" alignItems="center" justifyContent="space-between" paddingHorizontal={5} paddingBottom={4} gap={3}>
      <Box flexDirection="row" alignItems="center" gap={3} flex={1}>
        {onBack ? (
          <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={onBack} />
        ) : (
          <Box width={32} />
        )}
        <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
          {title}
        </Text>
      </Box>
      {onSkip ? (
        <Pressable onPress={onSkip} hitSlop={8}>
          <Text variant="label" color="textMuted">
            {skipLabel}
          </Text>
        </Pressable>
      ) : (
        <Box width={32} />
      )}
    </Box>
  )
}
