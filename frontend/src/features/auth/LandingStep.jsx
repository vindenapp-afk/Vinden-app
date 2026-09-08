import { useState } from 'react'
import { Flex, Box, Heading, TextField, Button, Text, Separator } from '@radix-ui/themes'
import PhoneShell from '../../components/PhoneShell.jsx'
import Logo from '../../components/Logo.jsx'
import { GoogleIcon, AppleIcon } from '../../components/BrandIcons.jsx'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function LandingStep({ email, setEmail, onContinue, onSocialLogin }) {
  const [touched, setTouched] = useState(false)
  const showError = touched && email.length > 0 && !EMAIL_RE.test(email)
  const canContinue = EMAIL_RE.test(email)

  return (
    <PhoneShell>
      <Flex direction="column" flexGrow="1" px="5" pt="6">
        <Flex direction="column" align="center" gap="3" mb="6">
          <Logo />
          <Heading size="6" weight="bold">
            Login or Signup
          </Heading>
        </Flex>

        <Flex direction="column" gap="1" mb="4">
          <TextField.Root
            size="3"
            placeholder="joe@gmail.com"
            value={email}
            color={showError ? 'red' : undefined}
            variant={showError ? 'soft' : 'surface'}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setTouched(true)}
            style={showError ? { boxShadow: '0 0 0 1px var(--red-8)' } : undefined}
          />
          {showError && (
            <Text size="1" color="red">
              Enter a valid email address
            </Text>
          )}
        </Flex>

        <Button size="3" disabled={!canContinue} onClick={() => onContinue(email)} mb="5">
          Continue
        </Button>

        <Flex align="center" gap="3" mb="5">
          <Separator style={{ flex: 1 }} />
          <Text size="2" color="gray">or</Text>
          <Separator style={{ flex: 1 }} />
        </Flex>

        <Flex direction="column" gap="3">
          <Button size="3" variant="surface" color="gray" onClick={() => onSocialLogin('google')}>
            <GoogleIcon /> Sign in with Google
          </Button>
          <Button size="3" variant="surface" color="gray" onClick={() => onSocialLogin('apple')}>
            <AppleIcon /> Sign in with Apple
          </Button>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
