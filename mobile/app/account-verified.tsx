import { router } from 'expo-router'
import { Box } from '../src/ui'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import { AuthScreen, PillButton } from '../src/features/auth/authUi'

/**
 * Figma: Authentication/Sign Up Verify OTP/Account Verified.png. By the time
 * this screen is reached, verify-otp.tsx has already called AuthProvider's
 * verifyOtp (which mints the session) — this screen is a deliberate pause
 * before the app moves on, not a router redirect target itself. "Let's Get
 * Started" hands off to app/index.tsx's status/route redirect, which sends a
 * fresh signup to /onboarding.
 *
 * The illustration (green check over a password box) is drawn from the
 * frame's measurements — 148×171pt, centred.
 */
function Illustration() {
  return (
    <Svg width={148} height={171} viewBox="0 0 148 171">
      <Circle cx={73.5} cy={60.5} r={61} fill="#5bce82" />
      <Path d="M40.5 60 L64 79 L104 35" fill="none" stroke="#0f1115" strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" />
      <Rect x={1.5} y={129.5} width={145} height={40.5} rx={9} fill="#ffffff" stroke="#0f1115" strokeWidth={3} />
      {[27.5, 50.5, 73.5, 96.5, 119.5].map((cx) => (
        <Circle key={cx} cx={cx} cy={150} r={5.5} fill="#2878f0" />
      ))}
    </Svg>
  )
}

export default function AccountVerifiedScreen() {
  return (
    <AuthScreen
      title="Account Successfully Created"
      compactSubtitle
      subtitle={'Your account has been created successfully.\nWelcome to Vinden'}
      footer={<PillButton label="Let’s Get Started" tone="success" onPress={() => router.replace('/')} />}
    >
      <Box alignItems="center" style={{ marginTop: 44 }}>
        <Illustration />
      </Box>
    </AuthScreen>
  )
}
