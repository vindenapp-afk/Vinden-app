import { router } from 'expo-router'
import { useTheme } from '@shopify/restyle'
import { Box, Text, Button, Icon, HatchProvider } from '@hatch/ui'
import type { Theme } from '@hatch/ui'

/**
 * Port of the Figma "Account Verified" success frame. By the time this
 * screen is reached, verify-otp.tsx has already called AuthProvider's
 * verifyOtp (which mints the session) — this screen is a deliberate pause
 * before the app actually moves on, not a router redirect target itself.
 * "Let's Get Started" hands off to app/index.tsx's existing status/route
 * redirect, which sends a fresh signup to /onboarding.
 */
function AccountVerifiedBody() {
  const theme = useTheme<Theme>()
  return (
    <Box flex={1} backgroundColor="bg" alignItems="center" paddingHorizontal={6} paddingTop={10}>
      <Text variant="heading" style={{ textAlign: 'center' }}>Account Successfully Created</Text>
      <Text variant="body" color="textMuted" style={{ textAlign: 'center', marginTop: 8 }}>
        Your account has been created successfully.{'\n'}Welcome to Hatch.
      </Text>

      <Box
        width={140}
        height={140}
        borderRadius="full"
        alignItems="center"
        justifyContent="center"
        style={{ backgroundColor: theme.controlColors.success.soft.bg }}
        marginTop={9}
        marginBottom={9}
      >
        <Icon name="check" size="lg" color="successText" />
      </Box>

      <Box flex={1} />

      <Box width="100%" marginBottom={9}>
        <Button size={4} color="success" onPress={() => router.replace('/')}>
          Let&apos;s Get Started
        </Button>
      </Box>
    </Box>
  )
}

export default function AccountVerifiedScreen() {
  return (
    <HatchProvider mode="light">
      <AccountVerifiedBody />
    </HatchProvider>
  )
}
