import { Flex, Heading, Text, Button } from '@radix-ui/themes'
import PhoneShell from '../../components/PhoneShell.jsx'
import ScreenHeader from '../../components/ScreenHeader.jsx'
import StepProgress from '../../components/StepProgress.jsx'

export default function AllSetStep({ onBack, onFinish }) {
  return (
    <PhoneShell>
      <ScreenHeader title="You&apos;re all set!" onBack={onBack} />
      <StepProgress total={5} current={5} />
      <Flex direction="column" flexGrow="1" align="center" justify="center" px="6" gap="4">
        <img src="/onboarding-allset.png" alt="" width="220" height="220" style={{ display: 'block' }} />
        <Heading size="6" weight="bold" align="center">
          Welcome to Your New Beginning
        </Heading>
        <Text size="2" color="gray" align="center">
          Start exploring communities, events, and opportunities made just for you. Your journey starts here.
        </Text>
      </Flex>
      <Flex px="5" pb="5">
        <Button size="3" style={{ width: '100%' }} onClick={onFinish}>
          Let&apos;s start
        </Button>
      </Flex>
    </PhoneShell>
  )
}
