import { useState } from 'react'
import { Flex, Heading, Text, TextField, Button, IconButton } from '@radix-ui/themes'
import { Pencil1Icon, EyeOpenIcon, EyeClosedIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import ScreenHeader from '../../components/ScreenHeader.jsx'
import Logo from '../../components/Logo.jsx'

// Mock "existing account" so the login path can actually be tried end to end.
export const MOCK_ACCOUNT = { email: 'jizan@hatch.com', password: 'Password123!' }

export default function LoginPasswordStep({ email, onEditEmail, onBack, onLogin, onForgotPassword, onCreateAccount }) {
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')

  const handleContinue = () => {
    if (email === MOCK_ACCOUNT.email && password === MOCK_ACCOUNT.password) {
      setError('')
      onLogin()
    } else {
      setError('Incorrect password. Please try again.')
    }
  }

  return (
    <PhoneShell>
      <ScreenHeader title="" onBack={onBack} />
      <Flex direction="column" flexGrow="1" px="5">
        <Flex direction="column" align="center" gap="3" mb="6">
          <Logo />
          <Heading size="6" weight="bold">Login</Heading>
        </Flex>

        <Flex direction="column" gap="1" mb="4">
          <Text size="2" weight="medium">Enter mail address</Text>
          <TextField.Root size="3" value={email} readOnly>
            <TextField.Slot side="right">
              <IconButton variant="ghost" color="gray" size="1" onClick={onEditEmail}>
                <Pencil1Icon />
              </IconButton>
            </TextField.Slot>
          </TextField.Root>
        </Flex>

        <Flex direction="column" gap="1" mb="2">
          <Text size="2" weight="medium">Password</Text>
          <TextField.Root
            size="3"
            type={show ? 'text' : 'password'}
            placeholder="Enter password"
            value={password}
            color={error ? 'red' : undefined}
            onChange={(e) => {
              setPassword(e.target.value)
              if (error) setError('')
            }}
          >
            <TextField.Slot side="right">
              <IconButton variant="ghost" color="gray" size="1" onClick={() => setShow((s) => !s)}>
                {show ? <EyeClosedIcon /> : <EyeOpenIcon />}
              </IconButton>
            </TextField.Slot>
          </TextField.Root>
          {error && <Text size="1" color="red">{error}</Text>}
        </Flex>

        <Button size="3" disabled={!password} onClick={handleContinue} mt="4" mb="4">
          Continue
        </Button>

        <Text size="2" color="accent" align="center" className="tap-target" onClick={onForgotPassword} mb="3">
          Reset Password
        </Text>
        <Text size="2" color="gray" align="center">
          Don&apos;t have an account?{' '}
          <Text color="accent" weight="medium" className="tap-target" onClick={onCreateAccount}>
            Create Account
          </Text>
        </Text>
      </Flex>
    </PhoneShell>
  )
}
