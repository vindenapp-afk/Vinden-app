import { type ComponentRef, useRef, useState } from 'react'
import { Pressable, type TextInput } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Box, Text } from '../../src/ui'
import { useAuth } from '../../src/state/AuthProvider'
import { AuthScreen, PillButton, FieldError, AUTH_COLORS } from '../../src/features/auth/authUi'
import { PillField } from '../../src/features/auth/PillField'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const label = { fontSize: 16, lineHeight: 24, fontFamily: 'Graphik-Medium' } as const

/**
 * Second screen of the flow — Figma: Authentication/Login Password/
 * "Enter Password". The email arrives from the Landing screen (`welcome`)
 * and stays editable via the pencil. "Reset Password" needs a valid email —
 * it calls forgotPassword(email) then hands off to reset-password.tsx.
 * Continue stays disabled while an error shows (Figma error frames), so a
 * rejected attempt can't be resubmitted unchanged.
 */
export default function LoginScreen() {
  const { email: emailParam } = useLocalSearchParams<{ email?: string }>()
  const { signIn, forgotPassword } = useAuth()
  const [email, setEmail] = useState(emailParam ?? '')
  const [emailTouched, setEmailTouched] = useState(false)
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resetting, setResetting] = useState(false)
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null)

  const emailValid = EMAIL_RE.test(email)
  const emailError = emailTouched && email.length > 0 && !emailValid ? 'Enter a valid email address' : ''
  const canSubmit = emailValid && password.length > 0 && !emailError && !error && !submitting

  const handleSubmit = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    setError('')
    try {
      await signIn({ email: email.trim(), password })
    } catch (err: any) {
      setError(err?.message || 'Incorrect password')
      setSubmitting(false)
    }
  }

  const handleResetPassword = async () => {
    if (!emailValid) {
      setEmailTouched(true)
      emailRef.current?.focus()
      return
    }
    setResetting(true)
    setError('')
    try {
      await forgotPassword({ email: email.trim() })
      router.push({ pathname: '/reset-password', params: { email: email.trim() } })
    } catch (err: any) {
      setError(err?.message || 'Could not start a password reset.')
    } finally {
      setResetting(false)
    }
  }

  return (
    <AuthScreen title="Login">
      <Text style={label}>Enter mail address</Text>
      <Box style={{ marginTop: 9 }}>
        <PillField
          ref={emailRef}
          value={email}
          onChangeText={(v) => {
            setEmail(v)
            if (error) setError('')
          }}
          onBlur={() => setEmailTouched(true)}
          placeholder="you@example.com"
          accessibilityLabel="Email"
          autoCapitalize="none"
          autoComplete="username"
          keyboardType="email-address"
          icon="edit"
          iconAccessibilityLabel="Edit email"
          onIconPress={() => emailRef.current?.focus()}
          hasError={!!emailError}
        />
      </Box>
      {emailError ? <FieldError>{emailError}</FieldError> : null}

      <Text style={[label, { marginTop: 24 }]}>Password</Text>
      <Box style={{ marginTop: 9 }}>
        <PillField
          value={password}
          onChangeText={(v) => {
            setPassword(v)
            if (error) setError('')
          }}
          placeholder="Enter password"
          accessibilityLabel="Password"
          secureTextEntry={!show}
          autoComplete="current-password"
          icon={show ? 'eye' : 'eyeOff'}
          iconAccessibilityLabel={show ? 'Hide password' : 'Show password'}
          onIconPress={() => setShow((s) => !s)}
          hasError={!!error}
          onSubmitEditing={handleSubmit}
        />
      </Box>
      {error ? <FieldError>{error}</FieldError> : null}

      <Box style={{ marginTop: 24 }}>
        <PillButton label={submitting ? 'Logging in…' : 'Continue'} disabled={!canSubmit} onPress={handleSubmit} />
      </Box>

      <Box alignItems="center" style={{ marginTop: 28 }}>
        <Pressable onPress={handleResetPassword} disabled={resetting}>
          <Text style={{ fontSize: 14, lineHeight: 24 }} color="textMuted">{resetting ? 'Sending…' : 'Reset Password'}</Text>
        </Pressable>
        <Pressable onPress={() => router.push({ pathname: '/create-account', params: emailValid ? { email: email.trim() } : {} })} style={{ marginTop: 11 }}>
          <Box flexDirection="row" style={{ gap: 12 }}>
            <Text style={{ fontSize: 14, lineHeight: 24, color: AUTH_COLORS.subtle }}>Don’t have an account?</Text>
            <Text style={{ fontSize: 14, lineHeight: 24, color: AUTH_COLORS.link }}>Create Account</Text>
          </Box>
        </Pressable>
      </Box>
    </AuthScreen>
  )
}
