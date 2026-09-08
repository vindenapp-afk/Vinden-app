import { Flex, Text, TextField, Button } from '@radix-ui/themes'
import PhoneShell from '../../components/PhoneShell.jsx'
import ScreenHeader from '../../components/ScreenHeader.jsx'
import StepProgress from '../../components/StepProgress.jsx'

export default function NameStep({ data, setData, onBack, onNext, total }) {
  const canContinue = data.firstName.trim().length > 0 && data.lastName.trim().length > 0

  return (
    <PhoneShell>
      <ScreenHeader title="What should we call you?" onBack={onBack} />
      <StepProgress total={total} current={1} />
      <Flex direction="column" gap="4" px="5" flexGrow="1">
        <Flex direction="column" gap="1">
          <Text size="2" weight="medium">First Name</Text>
          <TextField.Root
            size="3"
            placeholder="John"
            value={data.firstName}
            onChange={(e) => setData({ ...data, firstName: e.target.value })}
          />
        </Flex>
        <Flex direction="column" gap="1">
          <Text size="2" weight="medium">Last Name</Text>
          <TextField.Root
            size="3"
            placeholder="Doe"
            value={data.lastName}
            onChange={(e) => setData({ ...data, lastName: e.target.value })}
          />
        </Flex>
      </Flex>
      <Flex px="5" pb="5" pt="4">
        <Button size="3" style={{ width: '100%' }} disabled={!canContinue} onClick={onNext}>
          Continue
        </Button>
      </Flex>
    </PhoneShell>
  )
}
