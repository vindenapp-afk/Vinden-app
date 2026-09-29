import { useRef, useState } from 'react'
import { Image, KeyboardAvoidingView, Platform, Pressable, type TextInput } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, Button, HatchProvider } from '@hatch/ui'
import { useAuth } from '../../src/state/AuthProvider'
import { PillField } from '../../src/features/auth/PillField'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Port of frontend/src/features/auth/LoginScreen.jsx, restyled against the
 * real Figma export (Authentication/Login Password/Enter Password.png) —
 * the web version was itself only an approximation (its Logo.jsx component
 * says as much) built before that export existed. Forced to light mode
 * (nested HatchProvider) because every auth frame in the export is light —
 * there's no dark variant in the design to match, so this fixed brand
 * screen shouldn't shift with the OS theme the way the rest of the app does.
 *
 * Google Sign-In is still deferred (needs a native OAuth flow). "Reset
 * Password" needs a valid email already typed here — it calls
 * forgotPassword(email) then hands off to reset-password.tsx.
 */
function LoginBody() {
  const { signIn, forgotPassword } = useAuth()
  const [email, setEmail] = useState('')
  const [emailTouched, setEmailTouched] = useState(false)
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resetting, setResetting] = useState(false)
  const emailRef = useRef<TextInput>(null)

  const emailValid = EMAIL_RE.test(email)
  const emailError = emailTouched && email.length > 0 && !emailValid ? 'Enter a valid email address' : ''
  // Matches the Figma error frames: Continue stays disabled while an error
  // is showing, so a rejected attempt can't be resubmitted unchanged —
  // editing either field clears its error and re-enables Continue.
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
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Box flex={1} backgroundColor="bg" paddingHorizontal={6} paddingTop={9}>
        <Box alignItems="center" gap={3} marginBottom={7}>
          <Image source={require('../../assets/auth/hatch-logo.png')} style={{ width: 72, height: 72 }} />
          <Text variant="heading">Login</Text>
        </Box>

        <Box gap={2} marginBottom={4}>
          <Text variant="label">Enter mail address</Text>
          <PillField
            ref={emailRef}
            value={email}
            onChangeText={(v) => {
              setEmail(v)
              if (error) setError('')
            }}
            onBlur={() => setEmailTouched(true)}
            placeholder="you@hatch.com"
            accessibilityLabel="Email"
            autoCapitalize="none"
            autoComplete="username"
            keyboardType="email-address"
            icon="edit"
            iconAccessibilityLabel="Edit email"
            onIconPress={() => emailRef.current?.focus()}
            hasError={!!emailError}
          />
          {emailError ? <Text variant="caption" color="dangerText">{emailError}</Text> : null}
        </Box>

        <Box gap={2} marginBottom={2}>
          <Text variant="label">Password</Text>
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
          />
          {error ? <Text variant="caption" color="dangerText">{error}</Text> : null}
        </Box>

        <Box marginTop={5}>
          <Button
            size={4}
            variant={canSubmit ? 'solid' : 'soft'}
            color={canSubmit ? 'accent' : 'neutral'}
            disabled={!canSubmit}
            onPress={handleSubmit}
          >
            {submitting ? 'Logging in…' : 'Continue'}
          </Button>
        </Box>

        <Box alignItems="center" gap={4} marginTop={5}>
          <Pressable onPress={handleResetPassword} disabled={resetting}>
            <Text variant="body" color="textMuted">{resetting ? 'Sending…' : 'Reset Password'}</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/create-account')}>
            <Box flexDirection="row" gap={1}>
              <Text variant="body" color="textMuted">Don&apos;t have an account?</Text>
              <Text variant="bodyStrong" color="accentText">Create Account</Text>
            </Box>
          </Pressable>
        </Box>
      </Box>
    </KeyboardAvoidingView>
  )
}

export default function LoginScreen() {
  return (
    <HatchProvider mode="light">
      <LoginBody />
    </HatchProvider>
  )
}
