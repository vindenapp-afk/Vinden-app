import { useEffect, useState } from 'react'
import { Pressable } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Box, Text } from '../../src/ui'
import { useAuth } from '../../src/state/AuthProvider'
import { AuthScreen, PillButton, FieldError, LinkRow, AUTH_COLORS } from '../../src/features/auth/authUi'
import { PillField } from '../../src/features/auth/PillField'
import { PasswordRulesChecklist, passwordMeetsAllRules } from '../../src/features/auth/PasswordRules'
import { useOtpDigits, OtpBoxRow, OTP_DIGITS } from '../../src/features/auth/OtpInput'

const RESEND_COOLDOWN_S = 30
const small = { fontSize: 14, lineHeight: 24 } as const

/**
 * Figma: Authentication/Reset Password/* — "Enter OTP" (stages 1–3) then
 * "Enter Password". Reached from login.tsx's "Reset Password" link, which has
 * already called forgotPassword(email). Two local steps in one screen: the
 * backend verifies the OTP and sets the new password in a single call
 * (EmailAuthService.resetPassword), so the code is only held in state between
 * the steps and never "spent" until the real submit.
 */
export default function ResetPasswordScreen() {
  const { email: emailParam } = useLocalSearchParams<{ email: string }>()
  const email = emailParam ?? ''
  const { resendOtp, resetPassword } = useAuth()

  const [step, setStep] = useState<'otp' | 'password'>('otp')
  const [error, setError] = useState('')
  const [resending, setResending] = useState(false)
  const [resendAvailableAt, setResendAvailableAt] = useState(() => Date.now() + RESEND_COOLDOWN_S * 1000)
  const [secondsLeft, setSecondsLeft] = useState(RESEND_COOLDOWN_S)

  const otp = useOtpDigits(() => {
    setError('')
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
  const [show, setShow] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const rulesMet = passwordMeetsAllRules(password)
  const confirmMismatch = confirm.length > 0 && confirm !== password
  const canSubmit = rulesMet && confirm === password && !submitting

  const submitNewPassword = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    setError('')
    try {
      await resetPassword({ email, code: otp.code, newPassword: password })
      router.replace({ pathname: '/login', params: { email } })
    } catch (err: any) {
      setSubmitting(false)
      // The code was rejected (likely expired between steps) — send them back
      // to re-enter or resend it rather than dead-ending on a retry that will
      // just fail the same way.
      setError(err?.message || 'Invalid OTP, please re-enter the OTP.')
      setStep('otp')
      otp.reset()
    }
  }

  const goLogin = () => router.replace({ pathname: '/login', params: email ? { email } : {} })
  const goCreate = () => router.replace({ pathname: '/create-account' })

  if (step === 'password') {
    return (
      <AuthScreen title="Reset Password" subtitle="Please create a new password." large>
        <PillField
          filled
          value={password}
          onChangeText={setPassword}
          placeholder="Enter password"
          accessibilityLabel="Password"
          secureTextEntry={!show}
          autoComplete="new-password"
        />
        <Box style={{ marginTop: 13 }}>
          <PillField
            filled
            value={confirm}
            onChangeText={setConfirm}
            placeholder="Confirm password"
            accessibilityLabel="Confirm password"
            secureTextEntry={!show}
            autoComplete="new-password"
            icon={show ? 'eyeOff' : 'eye'}
            iconAccessibilityLabel={show ? 'Hide password' : 'Show password'}
            onIconPress={() => setShow((s) => !s)}
            hasError={confirmMismatch}
          />
        </Box>
        {confirmMismatch ? <FieldError>Passwords don’t match</FieldError> : null}

        {/* The Figma frame shows no rules list; it appears only once the typed
            password is still failing a rule, so the disabled button is explained. */}
        {password.length > 0 && !rulesMet ? (
          <Box style={{ marginTop: 23.5 }}>
            <PasswordRulesChecklist password={password} />
          </Box>
        ) : null}

        {error ? <FieldError>{error}</FieldError> : null}

        <Box style={{ marginTop: 25 }}>
          <PillButton label={submitting ? 'Resetting…' : 'Reset Password'} disabled={!canSubmit} onPress={submitNewPassword} />
        </Box>

        <Box style={{ marginTop: 24.5, gap: 3.5 }}>
          <LinkRow lead="Already have an account?" action="Login" onPress={goLogin} />
          <LinkRow lead="" action="Create new account" onPress={goCreate} />
        </Box>
      </AuthScreen>
    )
  }

  return (
    <AuthScreen
      title="Verify your account"
      subtitle={
        <>
          An OTP has been sent to your registered email{'\n'}address,{' '}
          <Text style={{ fontSize: 14, lineHeight: 20, color: '#1c2024', fontFamily: 'Graphik-Medium' }}>{email}</Text>.
        </>
      }
    >
      <OtpBoxRow digits={otp.digits} refs={otp.refs} hasError={!!error} setDigit={otp.setDigit} onKeyPress={otp.onKeyPress} />
      {error ? <FieldError>{error}</FieldError> : null}

      <Box style={{ marginTop: error ? 19 : 20.5 }}>
        <PillButton label="Verify" disabled={otp.code.length !== OTP_DIGITS} onPress={() => setStep('password')} />
      </Box>

      {secondsLeft > 0 ? (
        <Box alignItems="center" style={{ marginTop: 21.5 }}>
          <Text style={{ ...small, color: AUTH_COLORS.subtle }}>
            Resend in <Text style={{ ...small, color: '#60646c' }}>{secondsLeft}s</Text>
          </Text>
        </Box>
      ) : (
        <Box alignItems="center" style={{ marginTop: 40.5 }}>
          <Pressable onPress={handleResend} disabled={resending} style={{ flexDirection: 'row', gap: 6 }}>
            <Text style={{ ...small, color: AUTH_COLORS.subtle }}>Didn&apos;t receive the code?</Text>
            <Text style={{ fontSize: 12, lineHeight: 24, color: AUTH_COLORS.link }}>{resending ? 'Resending…' : 'Resend OTP'}</Text>
          </Pressable>
          <Text style={{ ...small, color: '#1c2024', marginTop: 13.5 }}>or</Text>
          <Box style={{ marginTop: 14, gap: 3.5 }}>
            <LinkRow lead="Already have an account?" action="Login" onPress={goLogin} />
            <LinkRow lead="" action="Create new account" onPress={goCreate} />
          </Box>
        </Box>
      )}
    </AuthScreen>
  )
}
