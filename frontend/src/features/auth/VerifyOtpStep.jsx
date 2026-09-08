import { useEffect, useState } from 'react'
import { Flex, Heading, Text, Button, IconButton } from '@radix-ui/themes'
import { Pencil1Icon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import ScreenHeader from '../../components/ScreenHeader.jsx'
import StepProgress from '../../components/StepProgress.jsx'
import Logo from '../../components/Logo.jsx'
import OtpInput from '../../components/OtpInput.jsx'

const MOCK_OTP = '123456'

export default function VerifyOtpStep({
  email,
  onBack,
  onEditEmail,
  onVerified,
  progress, // { current, total } or null to hide
  title = 'Verify Your Email',
}) {
  const [otp, setOtp] = useState('')
  const [error, setError] = useState('')
  const [seconds, setSeconds] = useState(30)

  useEffect(() => {
    if (seconds === 0) return
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [seconds])

  const complete = otp.length === 6

  const handleVerify = () => {
    if (otp === MOCK_OTP) {
      setError('')
      onVerified()
    } else {
      setError('Incorrect code. Please check and try again.')
    }
  }

  return (
    <PhoneShell>
      <ScreenHeader title="" onBack={onBack} />
      {progress && <StepProgress total={progress.total} current={progress.current} />}
      <Flex direction="column" flexGrow="1" px="5">
        <Flex direction="column" align="center" gap="3" mb="6">
          <Logo />
          <Heading size="6" weight="bold" align="center">{title}</Heading>
          <Text size="2" color="gray" align="center">
            We&apos;ve sent a 6-digit verification code to{' '}
            <Text weight="medium" color="gray" highContrast>{email}</Text>
          </Text>
        </Flex>

        <OtpInput length={6} value={otp} onChange={(v) => { setOtp(v); if (error) setError('') }} error={!!error} />
        {error && <Text size="1" color="red" mt="2">{error}</Text>}
        <Text size="1" color="gray" mt="1">Hint: {MOCK_OTP}</Text>

        <Button size="3" disabled={!complete} onClick={handleVerify} mt="5" mb="4">
          Verify
        </Button>

        <Flex justify="center" gap="1" mb="3">
          <Text size="2" color="gray">
            {seconds > 0 ? `Resend in ${seconds}s` : "Didn't receive the code?"}
          </Text>
          {seconds === 0 && (
            <Text size="2" color="accent" weight="medium" className="tap-target" onClick={() => setSeconds(30)}>
              Resend OTP
            </Text>
          )}
        </Flex>

        <Flex justify="center" align="center" gap="2">
          <IconButton variant="ghost" color="gray" size="1" onClick={onEditEmail}>
            <Pencil1Icon />
          </IconButton>
          <Text size="2" color="gray" className="tap-target" onClick={onEditEmail}>
            Edit mail address
          </Text>
        </Flex>
      </Flex>
    </PhoneShell>
  )
}
