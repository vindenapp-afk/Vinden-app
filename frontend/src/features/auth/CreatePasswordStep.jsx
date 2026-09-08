import { useState } from 'react'
import { Flex, Heading, Text, TextField, Button, IconButton } from '@radix-ui/themes'
import { EyeOpenIcon, EyeClosedIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import ScreenHeader from '../../components/ScreenHeader.jsx'
import Logo from '../../components/Logo.jsx'
import PasswordRulesList, { passwordIsValid } from '../../components/PasswordRules.jsx'

export default function CreatePasswordStep({ onBack, onCreated, onLogin, heading = 'Login', ctaLabel = 'Create Password' }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [touched, setTouched] = useState(false)

  const valid = passwordIsValid(password)
  const matches = confirm.length > 0 && confirm === password
  const showMismatch = touched && confirm.length > 0 && !matches
  const canSubmit = valid && matches

  return (
    <PhoneShell>
      <ScreenHeader title="" onBack={onBack} />
      <Flex direction="column" flexGrow="1" px="5">
        <Flex direction="column" align="center" gap="3" mb="5">
          <Logo />
          <Heading size="6" weight="bold">{heading}</Heading>
        </Flex>

        <Flex direction="column" gap="1" mb="3">
          <TextField.Root size="3" type={show ? 'text' : 'password'} placeholder="Enter password" value={password}
            onChange={(e) => setPassword(e.target.value)}>
            <TextField.Slot side="right">
              <IconButton variant="ghost" color="gray" size="1" onClick={() => setShow((s) => !s)}>
                {show ? <EyeClosedIcon /> : <EyeOpenIcon />}
              </IconButton>
            </TextField.Slot>
          </TextField.Root>
        </Flex>

        <Flex direction="column" gap="1" mb="1">
          <TextField.Root size="3" type={show ? 'text' : 'password'} placeholder="Confirm password" value={confirm}
            color={showMismatch ? 'red' : undefined}
            onChange={(e) => setConfirm(e.target.value)}
            onBlur={() => setTouched(true)}>
            <TextField.Slot side="right">
              <IconButton variant="ghost" color="gray" size="1" onClick={() => setShow((s) => !s)}>
                {show ? <EyeClosedIcon /> : <EyeOpenIcon />}
              </IconButton>
            </TextField.Slot>
          </TextField.Root>
          {showMismatch && <Text size="1" color="red">Passwords do not match</Text>}
        </Flex>

        <PasswordRulesList value={password} />

        <Button size="3" disabled={!canSubmit} onClick={onCreated} mt="3" mb="4">
          {ctaLabel}
        </Button>

        {onLogin && (
          <Text size="2" color="gray" align="center">
            Already have an account?{' '}
            <Text color="accent" weight="medium" className="tap-target" onClick={onLogin}>
              Login
            </Text>
          </Text>
        )}
      </Flex>
    </PhoneShell>
  )
}
