import { Box } from '@hatch/ui'
import { useTheme } from '@shopify/restyle'
import type { Theme } from '@hatch/ui'

// Segmented progress bar — ported from frontend/src/components/StepProgress.jsx,
// matching the Figma "Onboarding" page's 5-section Progress Bar component
// (product/solid/7 fill, neutral/translucent/3 track). Reads live theme
// colors (not hardcoded hex) so it stays correct in dark mode too.
export function StepProgress({ total, current }: { total: number; current: number }) {
  const theme = useTheme<Theme>()
  const fill = theme.controlColors.accent.solid.bg
  const track = theme.controlColors.neutral.surface.bg

  return (
    <Box flexDirection="row" gap={2} paddingHorizontal={5} paddingBottom={4}>
      {Array.from({ length: total }).map((_, i) => (
        <Box key={i} flex={1} height={8} borderRadius="full" style={{ backgroundColor: i < current ? fill : track }} />
      ))}
    </Box>
  )
}
