import { Box, Text, Icon } from '@hatch/ui'

export const PASSWORD_RULES: { key: string; label: string; test: (p: string) => boolean }[] = [
  { key: 'length', label: 'Minimum 8 characters', test: (p) => p.length >= 8 },
  { key: 'number', label: 'At least one number', test: (p) => /[0-9]/.test(p) },
  { key: 'symbol', label: 'At least one symbol', test: (p) => /[^A-Za-z0-9]/.test(p) },
  { key: 'uppercase', label: 'At least one uppercase letter', test: (p) => /[A-Z]/.test(p) },
]

export function passwordMeetsAllRules(password: string): boolean {
  return PASSWORD_RULES.every((r) => r.test(password))
}

function RuleRow({ label, met }: { label: string; met: boolean }) {
  return (
    <Box flexDirection="row" alignItems="center" gap={2}>
      <Icon name="check" size="sm" color={met ? 'successText' : 'textSubtle'} />
      <Text variant="body" color={met ? 'text' : 'textMuted'}>{label}</Text>
    </Box>
  )
}

export function PasswordRulesChecklist({ password }: { password: string }) {
  return (
    <Box gap={2}>
      {PASSWORD_RULES.map((r) => <RuleRow key={r.key} label={r.label} met={r.test(password)} />)}
    </Box>
  )
}
