import { KeyboardAvoidingView, Platform } from 'react-native'
import { Box, Text, TextField, Button } from '@hatch/ui'
import { ScreenHeader } from '../../components/ScreenHeader'
import { StepProgress } from '../../components/StepProgress'
import type { StepProps } from './types'

// Port of frontend/src/features/onboarding/NameStep.jsx — matches the Figma
// "Create Username" frame (pill text fields, product-blue Continue button).
export default function NameStep({ data, setData, onBack, onNext, total }: StepProps) {
  const canContinue = data.firstName.trim().length > 0 && data.lastName.trim().length > 0

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Box flex={1} backgroundColor="bg">
        <ScreenHeader title="What should we call you?" onBack={onBack} />
        <StepProgress total={total} current={1} />
        <Box flex={1} gap={4} paddingHorizontal={5}>
          <Box gap={1}>
            <Text variant="label">First Name</Text>
            <TextField
              size={3}
              placeholder="John"
              value={data.firstName}
              onChangeText={(v) => setData({ ...data, firstName: v })}
            />
          </Box>
          <Box gap={1}>
            <Text variant="label">Last Name</Text>
            <TextField
              size={3}
              placeholder="Doe"
              value={data.lastName}
              onChangeText={(v) => setData({ ...data, lastName: v })}
            />
          </Box>
        </Box>
        <Box paddingHorizontal={5} paddingBottom={5} paddingTop={4}>
          <Button size={4} disabled={!canContinue} onPress={onNext}>
            Continue
          </Button>
        </Box>
      </Box>
    </KeyboardAvoidingView>
  )
}
