import { useEffect, useState } from 'react'
import { Image, KeyboardAvoidingView, Platform, Pressable } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Box, Text, Button, HatchProvider } from '@hatch/ui'
import { useAuth } from '../../src/state/AuthProvider'
import { PillField } from '../../src/features/auth/PillField'
import { PasswordRulesChecklist, passwordMeetsAllRules } from '../../src/features/auth/PasswordRules'
import { useOtpDigits, OtpBoxRow, OTP_DIGITS } from '../../src/features/auth/OtpInput'

const RESEND_COOLDOWN_S = 30

/**
 * Port of the Figma "Reset Password" cluster (Enter OTP → Reset Password) —
 * reached from login.tsx's "Reset Password" link, which has already called
 * forgotPassword(email) before pushing here. Two local steps in one screen
 * (same simplification as Login/Create Account), since the backend verifies
 * the OTP and sets the new password in a single call
 * (EmailAuthService.resetPassword) rather than a separate "verify" step —
 * the code is only held in this screen's state between steps, never
 * "spent" until the real submit.
 */
function ResetPasswordBody() {
  const { email: emailParam } = useLocalSearchParams<{ email: string }>()
  const email = emailParam ?? ''
  const { resendOtp, resetPassword } = useAuth()

  const [step, setStep] = useState<'otp' | 'password'>('otp')
  const [error, setError] = useState('')
  const [resending, setResending] = useState(false)
  const [resendAvailableAt, setResendAvailableAt] = useState(() => Date.now() + RESEND_COOLDOWN_S * 1000)
  const [secondsLeft, setSecondsLeft] = useState(RESEND_COOLDOWN_S)

  const otp = useOtpDigits((code) => {
    setError('')
    setStep('password')
  })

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

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const rulesMet = passwordMeetsAllRules(password)
  const confirmError = confirm.length > 0 && confirm !== password ? 'Passwords don’t match' : ''
  const canSubmit = rulesMet && confirm === password && !submitting

  const submitNewPassword = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    setError('')
    try {
      await resetPassword({ email, code: otp.code, newPassword: password })
      router.replace('/welcome')
    } catch (err: any) {
      setSubmitting(false)
      // The code was rejected (likely expired between steps) — send them
      // back to re-enter or resend it rather than dead-ending on a retry
      // that will just fail the same way.
      setError(err?.message || 'Invalid OTP, please re-enter the OTP.')
      setStep('otp')
      otp.reset()
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Box flex={1} backgroundColor="bg" paddingHorizontal={6} paddingTop={9}>
        <Box alignItems="center" gap={3} marginBottom={6}>
          <Image source={require('../../assets/auth/hatch-logo.png')} style={{ width: 72, height: 72 }} />
          {step === 'otp' ? (
            <>
              <Text variant="heading" style={{ textAlign: 'center' }}>Verify your account</Text>
              <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>
                An OTP has been sent to your registered email address{'\n'}{email}.
              </Text>
            </>
          ) : (
            <>
              <Text variant="heading" style={{ textAlign: 'center' }}>Reset Password</Text>
              <Text variant="body" color="textMuted" style={{ textAlign: 'center' }}>Please create a new password.</Text>
            </>
          )}
        </Box>

        {step === 'otp' ? (
          <>
            <Box marginBottom={4}>
              <OtpBoxRow digits={otp.digits} refs={otp.refs} hasError={!!error} setDigit={otp.setDigit} onKeyPress={otp.onKeyPress} />
            </Box>

            {error ? <Text variant="caption" color="dangerText" style={{ marginBottom: 16, textAlign: 'center' }}>{error}</Text> : null}

            <Button
              size={4}
              variant={otp.code.length === OTP_DIGITS ? 'solid' : 'soft'}
              color={otp.code.length === OTP_DIGITS ? 'accent' : 'neutral'}
              disabled={otp.code.length !== OTP_DIGITS}
              onPress={() => setStep('password')}
            >
              Verify
            </Button>

            <Box alignItems="center" marginTop={5}>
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
            </Box>
          </>
        ) : (
          <>
            <Box gap={2} marginBottom={3}>
              <PillField
                value={password}
                onChangeText={setPassword}
                placeholder="Enter password"
                accessibilityLabel="Password"
                secureTextEntry={!showPassword}
                autoComplete="new-password"
                icon={showPassword ? 'eye' : 'eyeOff'}
                iconAccessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                onIconPress={() => setShowPassword((s) => !s)}
              />
            </Box>

            <Box gap={2} marginBottom={4}>
              <PillField
                value={confirm}
                onChangeText={setConfirm}
                placeholder="Confirm password"
                accessibilityLabel="Confirm password"
                secureTextEntry={!showConfirm}
                autoComplete="new-password"
                icon={showConfirm ? 'eye' : 'eyeOff'}
                iconAccessibilityLabel={showConfirm ? 'Hide password' : 'Show password'}
                onIconPress={() => setShowConfirm((s) => !s)}
                hasError={!!confirmError}
              />
              {confirmError ? <Text variant="caption" color="dangerText">{confirmError}</Text> : null}
            </Box>

            <Box marginBottom={5}>
              <PasswordRulesChecklist password={password} />
            </Box>

            {error ? <Text variant="caption" color="dangerText" style={{ marginBottom: 16 }}>{error}</Text> : null}

            <Button
              size={4}
              variant={canSubmit ? 'solid' : 'soft'}
              color={canSubmit ? 'accent' : 'neutral'}
              disabled={!canSubmit}
              onPress={submitNewPassword}
            >
              {submitting ? 'Resetting…' : 'Reset Password'}
            </Button>
          </>
        )}
      </Box>
    </KeyboardAvoidingView>
  )
}

export default function ResetPasswordScreen() {
  return (
    <HatchProvider mode="light">
      <ResetPasswordBody />
    </HatchProvider>
  )
}
