import { useState } from 'react'
import { Alert } from 'react-native'
import { router } from 'expo-router'
import { Box, Text } from '../../src/ui'
import { useAuth } from '../../src/state/AuthProvider'
import { AuthScreen, PillButton, ProviderButton, FieldError, AUTH } from '../../src/features/auth/authUi'
import { PillField } from '../../src/features/auth/PillField'
import { GoogleGlyph } from '../../src/features/auth/GoogleGlyph'
import { AppleGlyph } from '../../src/features/auth/AppleGlyph'
import { isGoogleSignInConfigured, useGoogleIdToken } from '../../src/utils/googleSignIn'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * First screen of the flow — Figma: Authentication/Fetch Mail Address/
 * "Landing Screen" ("Login or Signup"). Email-first: Continue hands the
 * address to the Login screen (password), which also links to Create Account.
 */
export default function WelcomeScreen() {
  const [email, setEmail] = useState('')
  const [touched, setTouched] = useState(false)
  const valid = EMAIL_RE.test(email.trim())
  // Error frame: shown once the field is left, or as soon as the text clearly is not an address.
  const showError = email.trim().length > 0 && !valid && (touched || (!email.includes('@') && email.trim().length >= 6))

  const onContinue = () => {
    if (valid) router.push({ pathname: '/login', params: { email: email.trim() } })
  }

  return (
    <AuthScreen title="Login or Signup">
      <PillField
        value={email}
        onChangeText={setEmail}
        onBlur={() => setTouched(true)}
        hasError={showError}
        placeholder="joe@gmail.com"
        accessibilityLabel="Email"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        returnKeyType="go"
        onSubmitEditing={onContinue}
      />
      {showError ? <FieldError>Enter a valid email address</FieldError> : null}
      <Box style={{ marginTop: showError ? 19 : 21 }}>
        <PillButton label="Continue" disabled={!valid} onPress={onContinue} />
      </Box>

      <Text style={{ textAlign: 'center', fontSize: 15, lineHeight: 24, marginTop: 22 }}>or</Text>

      <Box style={{ marginTop: 23, gap: 13 }}>
        {isGoogleSignInConfigured() && <GoogleSignInButton />}
        <ProviderButton
          label="Sign in with Apple"
          icon={<AppleGlyph size={24} />}
          onPress={() => Alert.alert('Sign in with Apple', "Sign in with Apple isn't available yet.")}
        />
      </Box>
    </AuthScreen>
  )
}

// Mount the OAuth hook only when this build has a Google client configured.
function GoogleSignInButton() {
  const { signInWithGoogle } = useAuth()
  const [busy, setBusy] = useState(false)
  const requestGoogleIdToken = useGoogleIdToken()

  const onPress = async () => {
    setBusy(true)
    try {
      await signInWithGoogle(await requestGoogleIdToken())
    } catch (err: any) {
      Alert.alert('Google sign-in failed', err?.message || 'Try again.')
      setBusy(false)
    }
  }

  return <ProviderButton label="Sign in with Google" icon={<GoogleGlyph size={AUTH.controlHeight - 15} />} disabled={busy} onPress={onPress} />
}
