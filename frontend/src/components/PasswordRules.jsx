import { Flex, Text } from '@radix-ui/themes'
import { CheckCircledIcon, CircleIcon } from '@radix-ui/react-icons'

export const PASSWORD_RULES = [
  { id: 'len', label: 'Minimum 8 characters', test: (v) => v.length >= 8 },
  { id: 'num', label: 'At least one number', test: (v) => /[0-9]/.test(v) },
  { id: 'sym', label: 'At least one symbol', test: (v) => /[^A-Za-z0-9]/.test(v) },
  { id: 'upper', label: 'At least one uppercase letter', test: (v) => /[A-Z]/.test(v) },
]

export function passwordIsValid(v) {
  return PASSWORD_RULES.every((r) => r.test(v))
}

export default function PasswordRulesList({ value }) {
  return (
    <Flex direction="column" gap="2" mt="1" mb="2">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(value)
        return (
          <Flex key={rule.id} align="center" gap="2">
            {met ? (
              <CheckCircledIcon color="var(--green-9)" width="16" height="16" style={{ color: 'var(--green-9)' }} />
            ) : (
              <CircleIcon width="16" height="16" style={{ color: 'var(--gray-7)' }} />
            )}
            <Text size="2" color={met ? undefined : 'gray'}>{rule.label}</Text>
          </Flex>
        )
      })}
    </Flex>
  )
}
