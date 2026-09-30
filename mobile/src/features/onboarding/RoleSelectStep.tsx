import { Pressable, View } from 'react-native'
import { Text } from '@hatch/ui'
import { OnbScreen, Checkbox15, ONB } from './onbUi'
import { RoleIcon } from '../../components/RoleIcon'
import { ROLE_OPTIONS, type RoleId } from '../../data/onboardingData'
import type { StepProps } from './types'

/**
 * Figma: Onboarding/Student|Founder|…/Select your Interests.png and
 * Adding Multiple roles/* (progress 3 of 5). Rows are 55pt pills 13pt apart;
 * several roles can be ticked — each then gets its own details form.
 */
export default function RoleSelectStep({ data, setData, onBack, onNext, total }: StepProps) {
  const toggleRole = (id: RoleId) => {
    const roles = data.roles.includes(id) ? data.roles.filter((r) => r !== id) : [...data.roles, id]
    setData({ ...data, roles })
  }

  return (
    <OnbScreen
      title="Tell us about yourself"
      onBack={onBack}
      current={3}
      total={total}
      contentTop={56.5}
      cta={{ label: 'Continue', disabled: data.roles.length === 0, onPress: onNext }}
    >
      <View style={{ gap: 13 }}>
        {ROLE_OPTIONS.map((role) => {
          const checked = data.roles.includes(role.id)
          return (
            <Pressable
              key={role.id}
              onPress={() => toggleRole(role.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              accessibilityLabel={role.label}
              style={{
                height: 55,
                borderRadius: 28,
                borderWidth: checked ? 1.5 : 1,
                borderColor: checked ? ONB.blue : '#ebebef',
                backgroundColor: '#ffffff',
                flexDirection: 'row',
                alignItems: 'center',
                paddingLeft: 19,
                paddingRight: 16,
              }}
            >
              <RoleIcon role={role.id} size={32} />
              <Text style={{ flex: 1, marginLeft: 9, fontSize: 17.5, color: ONB.dark }}>{role.label}</Text>
              <Checkbox15 checked={checked} />
            </Pressable>
          )
        })}
      </View>
    </OnbScreen>
  )
}
