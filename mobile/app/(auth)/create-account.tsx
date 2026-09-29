import { useRef, useState } from 'react'
import { Image, KeyboardAvoidingView, Platform, Pressable, type TextInput } from 'react-native'
import { router } from 'expo-router'
import { Box, Text, Button, HatchProvider } from '@hatch/ui'
import { useAuth } from '../../src/state/AuthProvider'
import { PillField } from '../../src/features/auth/PillField'
import { PasswordRulesChecklist, passwordMeetsAllRules } from '../../src/features/auth/PasswordRules'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Port of the Figma "Create Password" frame (Authentication/Create Password/
 * Enter Password*.png) — combined with the email step (Enter Mail Address)
 * into one screen, same simplification as the Login screen. Backed by the
 * new EmailAuthService.register (this session's addition — local auth was
 * previously a single hardcoded bootstrap admin, no real signup existed).
 */
function CreateAccountBody() {
  const { register } = useAuth()
  const [email, setEmail] = useState('')
  const [emailTouched, setEmailTouched] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const emailRef = useRef<TextInput>(null)

  const emailValid = EMAIL_RE.test(email)
  const emailError = emailTouched && email.length > 0 && !emailValid ? 'Enter a valid email address' : ''
  const rulesMet = passwordMeetsAllRules(password)
  const confirmError = confirm.length > 0 && confirm !== password ? 'Passwords don’t match' : ''
  const canSubmit = emailValid && rulesMet && confirm === password && !emailError && !submitting

  const handleSubmit = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    setError('')
    try {
      await register({ email: email.trim(), password })
      router.push({ pathname: '/verify-otp', params: { email: email.trim() } })
    } catch (err: any) {
      setError(err?.message || 'Could not create your account.')
      setSubmitting(false)
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Box flex={1} backgroundColor="bg" paddingHorizontal={6} paddingTop={9}>
        <Box alignItems="center" gap={3} marginBottom={7}>
          <Image source={require('../../assets/auth/hatch-logo.png')} style={{ width: 72, height: 72 }} />
          <Text variant="heading">Create account</Text>
        </Box>

        {error ? <Text variant="caption" color="dangerText" style={{ marginBottom: 12 }}>{error}</Text> : null}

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

        <Box gap={2} marginBottom={3}>
          <Text variant="label">Password</Text>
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

        <Button
          size={4}
          variant={canSubmit ? 'solid' : 'soft'}
          color={canSubmit ? 'accent' : 'neutral'}
          disabled={!canSubmit}
          onPress={handleSubmit}
        >
          {submitting ? 'Creating…' : 'Create Password'}
        </Button>

        <Box alignItems="center" marginTop={5}>
          <Pressable onPress={() => router.back()}>
            <Box flexDirection="row" gap={1}>
              <Text variant="body" color="textMuted">Already have an account?</Text>
              <Text variant="bodyStrong" color="accentText">Login</Text>
            </Box>
          </Pressable>
        </Box>
      </Box>
    </KeyboardAvoidingView>
  )
}

export default function CreateAccountScreen() {
  return (
    <HatchProvider mode="light">
      <CreateAccountBody />
    </HatchProvider>
  )
}
