import { Flex, Text, Button, Checkbox, Box } from '@radix-ui/themes'
import PhoneShell from '../../components/PhoneShell.jsx'
import ScreenHeader from '../../components/ScreenHeader.jsx'
import StepProgress from '../../components/StepProgress.jsx'
import { ROLE_OPTIONS } from '../../data/mockData.js'

export default function RoleSelectStep({ data, setData, onBack, onNext, onSkip, total }) {
  const toggleRole = (id) => {
    const roles = data.roles.includes(id) ? data.roles.filter((r) => r !== id) : [...data.roles, id]
    setData({ ...data, roles })
  }

  const canContinue = data.roles.length > 0

  return (
    <PhoneShell>
      <ScreenHeader title="Tell us about yourself" onBack={onBack} onSkip={onSkip} />
      <StepProgress total={total} current={3} />
      <Flex direction="column" gap="3" px="5" flexGrow="1">
        {ROLE_OPTIONS.map((role) => {
          const checked = data.roles.includes(role.id)
          return (
            <Flex
              key={role.id}
              align="center"
              justify="between"
              className="tap-target"
              onClick={() => toggleRole(role.id)}
              p="3"
              style={{
                border: `1px solid ${checked ? 'var(--accent-8)' : 'var(--gray-5)'}`,
                borderRadius: 'var(--radius-3)',
                background: checked ? 'var(--accent-2)' : 'transparent',
              }}
            >
              <Flex align="center" gap="3">
                <Box style={{ fontSize: 18, lineHeight: 1 }}>{role.emoji}</Box>
                <Text size="3" weight="medium">{role.label}</Text>
              </Flex>
              <Checkbox checked={checked} onCheckedChange={() => toggleRole(role.id)} />
            </Flex>
          )
        })}
      </Flex>
      <Flex px="5" pb="5" pt="4">
        <Button size="3" style={{ width: '100%' }} disabled={!canContinue} onClick={onNext}>
          Continue
        </Button>
      </Flex>
    </PhoneShell>
  )
}
