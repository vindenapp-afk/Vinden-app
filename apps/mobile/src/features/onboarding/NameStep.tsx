import { View } from 'react-native'
import { OnbScreen, Field } from './onbUi'
import { PillField } from '../auth/PillField'
import type { StepProps } from './types'

/** Figma: Onboarding/Username/Create Username.png (progress 1 of 5). */
export default function NameStep({ data, setData, onBack, onNext, total }: StepProps) {
  const canContinue = data.firstName.trim().length > 0 && data.lastName.trim().length > 0

  return (
    <OnbScreen
      title="What should we call you ?"
      onBack={onBack}
      current={1}
      total={total}
      contentTop={55.5}
      ctaBottom={48}
      cta={{ label: 'Continue', disabled: !canContinue, onPress: onNext }}
    >
      <View style={{ gap: 24 }}>
        <Field label="First Name">
          <PillField placeholder="John" accessibilityLabel="First name" value={data.firstName} onChangeText={(v) => setData({ ...data, firstName: v })} autoCapitalize="words" />
        </Field>
        <Field label="Last Name">
          <PillField placeholder="Doe" accessibilityLabel="Last name" value={data.lastName} onChangeText={(v) => setData({ ...data, lastName: v })} autoCapitalize="words" />
        </Field>
      </View>
    </OnbScreen>
  )
}
