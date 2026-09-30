import Svg, { Circle, Path } from 'react-native-svg'
import { Box, Text } from '@hatch/ui'

export const PASSWORD_RULES: { key: string; label: string; test: (p: string) => boolean }[] = [
  { key: 'length', label: 'Minimum 8 characters', test: (p) => p.length >= 8 },
  { key: 'number', label: 'At least one number', test: (p) => /[0-9]/.test(p) },
  { key: 'symbol', label: 'At least one symbol', test: (p) => /[^A-Za-z0-9]/.test(p) },
  { key: 'uppercase', label: 'At least one uppercase letter', test: (p) => /[A-Z]/.test(p) },
]

export function passwordMeetsAllRules(password: string): boolean {
  return PASSWORD_RULES.every((r) => r.test(password))
}

// Figma: a 14pt circle with a check — outlined grey when unmet, soft green fill
// with a green check when met (Authentication/Create Password/*.png).
function RuleIcon({ met }: { met: boolean }) {
  return (
    <Svg width={15} height={15} viewBox="0 0 15 15">
      <Circle cx={7.5} cy={7.5} r={7} fill={met ? '#bfe8d0' : 'none'} stroke={met ? '#bfe8d0' : '#d0d2d9'} strokeWidth={1} />
      <Path d="M4.6 7.7l2 2 3.8-4" fill="none" stroke={met ? '#2f9e6b' : '#c4c6cd'} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}

function RuleRow({ label, met }: { label: string; met: boolean }) {
  return (
    <Box flexDirection="row" alignItems="center" style={{ gap: 10, height: 24 }}>
      <RuleIcon met={met} />
      <Text style={{ fontSize: 14, lineHeight: 24, color: '#1c2024' }}>{label}</Text>
    </Box>
  )
}

/** Rows are 28pt apart in the design (24pt row + 4pt gap). */
export function PasswordRulesChecklist({ password }: { password: string }) {
  return (
    <Box style={{ gap: 4 }}>
      {PASSWORD_RULES.map((r) => <RuleRow key={r.key} label={r.label} met={r.test(password)} />)}
    </Box>
  )
}
