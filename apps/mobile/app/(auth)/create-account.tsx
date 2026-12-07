import { useState } from 'react'
import { router, useLocalSearchParams } from 'expo-router'
import { Box } from '../../src/ui'
import { useAuth } from '../../src/state/AuthProvider'
import { AuthScreen, PillButton, FieldError, LinkRow } from '../../src/features/auth/authUi'
import { PillField } from '../../src/features/auth/PillField'
import { PasswordRulesChecklist, passwordMeetsAllRules } from '../../src/features/auth/PasswordRules'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Figma: Authentication/Create Password/Enter Password*.png. The email comes
 * from the Landing/Login screens (`email` param); only if the screen is opened
 * without one (deep link) does it show an email field above the passwords.
 * NB: the design's heading on this frame reads "Login" — kept as drawn.
 */
export default function CreateAccountScreen() {
  const { email: emailParam } = useLocalSearchParams<{ email?: string }>()
  const { register } = useAuth()
  const [email, setEmail] = useState(emailParam ?? '')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const needsEmail = !emailParam
  const emailValid = EMAIL_RE.test(email.trim())
  const confirmMismatch = confirm.length > 0 && confirm !== password
  const canSubmit = emailValid && passwordMeetsAllRules(password) && confirm === password && !submitting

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
    <AuthScreen title="Login">
      {needsEmail ? (
        <Box style={{ marginBottom: 13 }}>
          <PillField
            value={email}
            onChangeText={setEmail}
            placeholder="joe@gmail.com"
            accessibilityLabel="Email"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
          />
        </Box>
      ) : null}

      <PillField
        filled
        value={password}
        onChangeText={(v) => {
          setPassword(v)
          if (error) setError('')
        }}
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

      <Box style={{ marginTop: 17.5 }}>
        <PasswordRulesChecklist password={password} />
      </Box>

      {error ? <FieldError>{error}</FieldError> : null}

      <Box style={{ marginTop: 19.5 }}>
        <PillButton label={submitting ? 'Creating…' : 'Create Password'} disabled={!canSubmit} onPress={handleSubmit} />
      </Box>

      <Box style={{ marginTop: 24.5 }}>
        <LinkRow lead="Already have an account?" action="Login" onPress={() => router.replace({ pathname: '/login', params: email ? { email } : {} })} />
      </Box>
    </AuthScreen>
  )
}
