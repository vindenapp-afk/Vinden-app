import { Pressable } from 'react-native'
import { Box, Text, Button, Checkbox } from '@hatch/ui'
import { useTheme } from '@shopify/restyle'
import type { Theme } from '@hatch/ui'
import { ScreenHeader } from '../../components/ScreenHeader'
import { StepProgress } from '../../components/StepProgress'
import { RoleIcon } from '../../components/RoleIcon'
import { ROLE_OPTIONS, type RoleId } from '../../data/onboardingData'
import type { StepProps } from './types'

// Port of frontend/src/features/onboarding/RoleSelectStep.jsx onto the Figma
// "Tell us about yourself" frame's pill "Tag" rows (icon + label + checkbox,
// accent border ring when selected) rather than the web's plain bordered box.
export default function RoleSelectStep({ data, setData, onBack, onNext, onSkip, total }: StepProps) {
  const theme = useTheme<Theme>()

  const toggleRole = (id: RoleId) => {
    const roles = data.roles.includes(id) ? data.roles.filter((r) => r !== id) : [...data.roles, id]
    setData({ ...data, roles })
  }

  const canContinue = data.roles.length > 0

  return (
    <Box flex={1} backgroundColor="bg">
      <ScreenHeader title="Tell us about yourself" onBack={onBack} onSkip={onSkip} />
      <StepProgress total={total} current={3} />
      <Box flex={1} gap={3} paddingHorizontal={5}>
        {ROLE_OPTIONS.map((role) => {
          const checked = data.roles.includes(role.id)
          return (
            <Pressable key={role.id} onPress={() => toggleRole(role.id)}>
              <Box
                flexDirection="row"
                alignItems="center"
                gap={3}
                paddingHorizontal={4}
                paddingVertical={3}
                borderRadius="full"
                borderWidth={checked ? 2 : 1}
                style={{
                  backgroundColor: theme.colors.surface,
                  borderColor: checked ? theme.colors.accent : theme.colors.border,
                }}
              >
                <RoleIcon icon={role.icon} size={32} />
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  {role.label}
                </Text>
                <Checkbox checked={checked} onValueChange={() => toggleRole(role.id)} accessibilityLabel={role.label} />
              </Box>
            </Pressable>
          )
        })}
      </Box>
      <Box paddingHorizontal={5} paddingBottom={5} paddingTop={4}>
        <Button size={4} disabled={!canContinue} onPress={onNext}>
          Continue
        </Button>
      </Box>
    </Box>
  )
}
