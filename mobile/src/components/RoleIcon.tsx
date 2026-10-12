import { Image } from 'react-native'
import type { RoleId } from '../data/onboardingData'

// The four role icons, cut from the Figma "Tell us about yourself" frame
// (64×64 each, assets/onboarding/roles/).
/* eslint-disable @typescript-eslint/no-require-imports */
const ICONS: Record<RoleId, number> = {
  student: require('../../assets/onboarding/roles/student.png'),
  founder: require('../../assets/onboarding/roles/founder.png'),
  professional: require('../../assets/onboarding/roles/professional.png'),
  freelancer: require('../../assets/onboarding/roles/freelancer.png'),
}

export function RoleIcon({ role, size = 32 }: { role: RoleId; size?: number }) {
  return <Image source={ICONS[role]} style={{ width: size, height: size }} resizeMode="contain" />
}
