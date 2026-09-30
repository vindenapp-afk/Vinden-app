import { useEffect, useState } from 'react'
import { Pressable } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Box, Text } from '@hatch/ui'
import { useAuth } from '../src/state/AuthProvider'
import { AuthScreen, PillButton, FieldError, AUTH_COLORS } from '../src/features/auth/authUi'
import { NotepadEditIcon } from '../src/features/auth/AuthIcons'
import { useOtpDigits, OtpBoxRow, OTP_DIGITS } from '../src/features/auth/OtpInput'

const RESEND_COOLDOWN_S = 30

/**
 * Figma: Authentication/Sign Up Verify OTP/Account Already Exist*.png +
 * Error States/Invalid OTP.png (frame names are reused in the export; the
 * content is the signup "Verify Your Email" step). Reached only from
 * create-account.tsx, which has already called EmailAuthService.register and
 * started the 30s resend cooldown the server enforces too.
 */
export default function VerifyOtpScreen() {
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
      setError(String(err?.message || 'Invalid OTP, please re-enter the OTP').replace(/\.$/, ''))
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

  const complete = otp.code.length === OTP_DIGITS

  // Figma error frame: editing the code clears the error and re-enables Continue.
  useEffect(() => {
    if (error && !complete) setError('')
  }, [error, complete])
  const small = { fontSize: 14, lineHeight: 24 } as const

  return (
    <AuthScreen
      title="Verify Your Email"
      subtitle={
        <>
          We’ve sent a 6-digit verification code to{'\n'}
          <Text style={{ fontSize: 14, lineHeight: 20, color: '#1c2024' }}>{email}.</Text>
        </>
      }
    >
      <OtpBoxRow digits={otp.digits} refs={otp.refs} hasError={!!error} setDigit={otp.setDigit} onKeyPress={otp.onKeyPress} />
      {error ? <FieldError>{error}</FieldError> : null}

      <Box style={{ marginTop: error ? 19 : 20.5 }}>
        <PillButton label={submitting ? 'Verifying…' : 'Continue'} disabled={!complete || submitting || !!error} onPress={() => submit(otp.code)} />
      </Box>

      <Box alignItems="center" style={{ marginTop: 21.5 }}>
        {secondsLeft > 0 ? (
          <Text style={{ ...small, color: AUTH_COLORS.subtle }}>
            Resend in <Text style={{ ...small, color: '#60646c' }}>{secondsLeft}s</Text>
          </Text>
        ) : (
          <Pressable onPress={handleResend} disabled={resending} style={{ flexDirection: 'row', gap: 6 }}>
            <Text style={{ ...small, color: AUTH_COLORS.subtle }}>Didn&apos;t receive the code?</Text>
            <Text style={{ fontSize: 12, lineHeight: 24, color: AUTH_COLORS.link }}>{resending ? 'Resending…' : 'Resend OTP'}</Text>
          </Pressable>
        )}

        <Pressable
          onPress={() => router.replace({ pathname: '/create-account' })}
          accessibilityRole="button"
          style={{
            marginTop: 9,
            height: 24,
            borderRadius: 12,
            paddingHorizontal: 10,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            backgroundColor: '#eef2fd',
          }}
        >
          <NotepadEditIcon size={15} />
          <Text style={{ fontSize: 12, fontFamily: 'Graphik-Medium', color: AUTH_COLORS.link }}>Edit mail address</Text>
        </Pressable>
      </Box>
    </AuthScreen>
  )
}
