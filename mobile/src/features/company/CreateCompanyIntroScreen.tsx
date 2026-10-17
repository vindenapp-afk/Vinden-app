import { router } from 'expo-router'
import { Box, Text, IconButton, Button } from '@hatch/ui'

// Port of frontend/src/features/company/CreateCompanyIntroScreen.jsx —
// Figma's "Create a Company" intro frame.
export default function CreateCompanyIntroScreen() {
  return (
    <Box flex={1} backgroundColor="bg">
      <Box flexDirection="row" alignItems="center" paddingHorizontal={5} paddingVertical={3}>
        <IconButton name="arrowLeft" accessibilityLabel="Back" variant="ghost" color="neutral" onPress={() => router.back()} />
      </Box>

      <Box flex={1} alignItems="center" justifyContent="center" gap={4} paddingHorizontal={6}>
        <Box width={120} height={120} borderRadius={6} alignItems="center" justifyContent="center" style={{ backgroundColor: '#F97316' }}>
          <Text style={{ fontSize: 48 }}>🚀</Text>
        </Box>
        <Text variant="display" style={{ textAlign: 'center' }}>Start Small, Dream Big</Text>
        <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
          Companies deserve the spotlight too. Start by launching your product on Vinden and let the world experience what
          you&apos;ve built. Whether it&apos;s a tool, an app, or a service — this is your space to shine.
        </Text>
        <Button size={4} onPress={() => router.push('/company/new/form')}>+ Create a Company</Button>
      </Box>
    </Box>
  )
}
