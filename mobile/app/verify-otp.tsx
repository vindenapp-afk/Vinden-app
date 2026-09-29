import { useEffect, useState } from 'react'
import { Image, KeyboardAvoidingView, Platform, Pressable } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useTheme } from '@shopify/restyle'
import { Box, Text, Button, Icon, HatchProvider } from '@hatch/ui'
import type { Theme } from '@hatch/ui'
import { useAuth } from '../src/state/AuthProvider'
import { useOtpDigits, OtpBoxRow, OTP_DIGITS } from '../src/features/auth/OtpInput'

const RESEND_COOLDOWN_S = 30

/**
 * Port of the Figma "Verify Your Email" OTP frame (Authentication/Sign Up
 * Verify OTP/Account Already Exist*.png — the frame names are stale/reused
 * in the export; the on-screen content is a standard signup email-verify
 * step). Reached only from create-account.tsx, which has already called
 * EmailAuthService.register and started the 30s resend cooldown it enforces
 * server-side too.
 */
function VerifyOtpBody() {
  const theme = useTheme<Theme>()
  const { email: emailParam } = useLocalSearchParams<{ email: string }>()
  const email = emailParam ?? ''
  const { verifyOtp, resendOtp } = useAuth()
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resending, setResending] = useState(false)
  const [resendAvailableAt, setResendAvailableAt] = useState(() => Date.now() + RESEND_COOLDOWN_S * 1000)
  const [secondsLeft, setSecondsLeft] = useState(RESEND_COOLDOWN_S)

  const submit = async (fullCode: string) => {
    setSubmitting(true)
    setError('')
    try {
      await verifyOtp({ email, code: fullCode })
      router.replace('/account-verified')
    } catch (err: any) {
      setError(err?.message || 'Invalid OTP, please re-enter the OTP.')
      setSubmitting(false)
    }
  }

  const otp = useOtpDigits(submit)

  useEffect(() => {
    const id = setInterval(() => {
      setSecondsLeft(Math.max(0, Math.ceil((resendAvailableAt - Date.now()) / 1000)))
    }, 250)
    return () => clearInterval(id)
  }, [resendAvailableAt])

  const handleResend = async () => {
    setResending(true)
    setError('')
    try {
      await resendOtp({ email })
      otp.reset()
      setResendAvailableAt(Date.now() + RESEND_COOLDOWN_S * 1000)
    } catch (err: any) {
      setError(err?.message || 'Could not resend the code.')
    } finally {
      setResending(false)
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Box flex={1} backgroundColor="bg" paddingHorizontal={6} paddingTop={9}>
        <Box alignItems="center" gap={3} marginBottom={6}>
          <Image source={require('../assets/auth/hatch-logo.png')} style={{ width: 72, height: 72 }} />
          <Text variant="heading" style={{ textAlign: 'center' }}>Verify Your Email</Text>
          <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
            We&apos;ve sent a 6-digit verification code to{'\n'}{email}.
          </Text>
        </Box>

        <Box marginBottom={4}>
          <OtpBoxRow digits={otp.digits} refs={otp.refs} hasError={!!error} setDigit={otp.setDigit} onKeyPress={otp.onKeyPress} />
        </Box>

        {error ? <Text variant="caption" color="dangerText" style={{ marginBottom: 16, textAlign: 'center' }}>{error}</Text> : null}

        <Button
          size={4}
          variant={otp.code.length === OTP_DIGITS ? 'solid' : 'soft'}
          color={otp.code.length === OTP_DIGITS ? 'accent' : 'neutral'}
          disabled={otp.code.length !== OTP_DIGITS || submitting}
          onPress={() => submit(otp.code)}
        >
          {submitting ? 'Verifying…' : 'Continue'}
        </Button>

        <Box alignItems="center" gap={4} marginTop={5}>
          {secondsLeft > 0 ? (
            <Text variant="body" color="textMuted">Resend in {secondsLeft}s</Text>
          ) : (
            <Pressable onPress={handleResend} disabled={resending}>
              <Box flexDirection="row" gap={1}>
                <Text variant="body" color="textMuted">Didn&apos;t receive the code?</Text>
                <Text variant="bodyStrong" color="accentText">{resending ? 'Resending…' : 'Resend OTP'}</Text>
              </Box>
            </Pressable>
          )}

          <Pressable onPress={() => router.back()}>
            <Box flexDirection="row" alignItems="center" gap={2} borderWidth={1} borderRadius="full" paddingHorizontal={3} paddingVertical={1} style={{ borderColor: theme.colors.border }}>
              <Icon name="edit" size="sm" color="textMuted" />
              <Text variant="caption" color="textMuted">Edit mail address</Text>
            </Box>
          </Pressable>
        </Box>
      </Box>
    </KeyboardAvoidingView>
  )
}

export default function VerifyOtpScreen() {
  return (
    <HatchProvider mode="light">
      <VerifyOtpBody />
    </HatchProvider>
  )
}
