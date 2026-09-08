import { Flex, Heading, Text, Button } from '@radix-ui/themes'
import { CheckIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import StepProgress from '../../components/StepProgress.jsx'

export default function AccountCreatedStep({ onGetStarted }) {
  return (
    <PhoneShell>
      <Flex height="32px" />
      <StepProgress total={5} current={5} />
      <Flex direction="column" flexGrow="1" align="center" justify="center" px="6" gap="4">
        <Flex
          align="center"
          justify="center"
          style={{ width: 88, height: 88, borderRadius: '50%', background: 'var(--green-9)' }}
        >
          <CheckIcon width="40" height="40" color="white" />
        </Flex>
        <Heading size="6" weight="bold" align="center">
          Account Successfully Created
        </Heading>
        <Text size="2" color="gray" align="center">
          Your account has been created successfully. Welcome to Hatch
        </Text>
      </Flex>
      <Flex px="5" pb="5">
        <Button size="3" color="green" style={{ width: '100%', color: 'var(--gray-12)' }} onClick={onGetStarted}>
          Let&apos;s Get Started
        </Button>
      </Flex>
    </PhoneShell>
  )
}
