import { useState } from 'react'
import { Flex, Heading, Text, TextField, Button, IconButton, Separator } from '@radix-ui/themes'
import { EyeOpenIcon, EyeClosedIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import Logo from '../../components/Logo.jsx'
import { useAuth } from '../../state/AuthProvider.jsx'
import { isGoogleSignInConfigured, requestGoogleIdToken } from '../../utils/googleSignIn.js'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function LoginScreen() {
  const { signIn, signInWithGoogle } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [googleBusy, setGoogleBusy] = useState(false)
  const googleEnabled = isGoogleSignInConfigured()

  const handleGoogle = async () => {
    setGoogleBusy(true)
    setError('')
    try {
      const idToken = await requestGoogleIdToken()
      await signInWithGoogle(idToken)
    } catch (err) {
      setError(err?.message || 'Google sign-in failed.')
      setGoogleBusy(false)
    }
  }

  const canSubmit = EMAIL_RE.test(email) && password.length > 0 && !submitting

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    setError('')
    try {
      await signIn({ email: email.trim(), password })
    } catch (err) {
      setError(err?.message || 'Login failed. Check your email and password.')
      setSubmitting(false)
    }
  }

  return (
    <PhoneShell>
      <Flex direction="column" flexGrow="1" px="5" pt="6" asChild>
        <form onSubmit={handleSubmit}>
          <Flex direction="column" align="center" gap="3" mb="6">
            <Logo />
            <Heading size="6" weight="bold">
              Log in
            </Heading>
          </Flex>

          <Flex direction="column" gap="1" mb="3">
            <Text size="2" weight="medium">Email</Text>
            <TextField.Root
              size="3"
              type="email"
              placeholder="admin@hatch.local"
              aria-label="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
            />
          </Flex>

          <Flex direction="column" gap="1" mb="2">
            <Text size="2" weight="medium">Password</Text>
            <TextField.Root
              size="3"
              type={show ? 'text' : 'password'}
              placeholder="Enter password"
              aria-label="Password"
              value={password}
              color={error ? 'red' : undefined}
              onChange={(e) => {
                setPassword(e.target.value)
                if (error) setError('')
              }}
              autoComplete="current-password"
            >
              <TextField.Slot side="right">
                <IconButton
                  type="button"
                  variant="ghost"
                  color="gray"
                  size="1"
                  aria-label={show ? 'Hide password' : 'Show password'}
                  onClick={() => setShow((s) => !s)}
                >
                  {show ? <EyeClosedIcon /> : <EyeOpenIcon />}
                </IconButton>
              </TextField.Slot>
            </TextField.Root>
            {error && (
              <Text size="1" color="red">
                {error}
              </Text>
            )}
          </Flex>

          <Button size="3" type="submit" disabled={!canSubmit} mt="4">
            {submitting ? 'Logging in…' : 'Log in'}
          </Button>

          {googleEnabled && (
            <>
              <Flex align="center" gap="3" my="4">
                <Separator size="4" style={{ flex: 1 }} />
                <Text size="1" color="gray">or</Text>
                <Separator size="4" style={{ flex: 1 }} />
              </Flex>
              <Button
                size="3"
                type="button"
                variant="surface"
                color="gray"
                disabled={googleBusy || submitting}
                onClick={handleGoogle}
              >
                {googleBusy ? 'Opening Google…' : 'Continue with Google'}
              </Button>
            </>
          )}
        </form>
      </Flex>
    </PhoneShell>
  )
}
