import { useState } from 'react'
import { Redirect, useLocalSearchParams } from 'expo-router'
import NameStep from '../../src/features/onboarding/NameStep'
import AvatarStep from '../../src/features/onboarding/AvatarStep'
import RoleSelectStep from '../../src/features/onboarding/RoleSelectStep'
import RoleDetailsStep from '../../src/features/onboarding/RoleDetailsStep'
import InterestsStep from '../../src/features/onboarding/InterestsStep'
import JoinCommunitiesStep from '../../src/features/onboarding/JoinCommunitiesStep'
import AllSetStep from '../../src/features/onboarding/AllSetStep'
import { initialOnboardingData, type OnboardingData } from '../../src/features/onboarding/types'
import type { RoleId } from '../../src/data/onboardingData'

/**
 * DEV ONLY — renders a single onboarding step with sample data so it can be
 * compared with the Figma frame without creating a real account each time.
 *   /dev/onboarding?step=name|avatar|roles|student|founder|professional|freelancer|interests|communities|done
 *   &roles=student,founder   (pre-ticked roles)   &topics=AI Tech,Python   (pre-selected interests)
 * Disabled (redirects home) in production builds.
 */
export default function DevOnboarding() {
  const { step = 'name', roles = '', topics = '' } = useLocalSearchParams<{ step?: string; roles?: string; topics?: string }>()
  const [data, setData] = useState<OnboardingData>({
    ...initialOnboardingData,
    roles: roles ? (roles.split(',') as RoleId[]) : [],
    interests: topics ? topics.split(',') : [],
  })
  if (!__DEV__) return <Redirect href="/" />

  const noop = () => {}
  const common = { data, setData, onBack: noop, onNext: noop, onSkip: noop, total: 5 }

  switch (step) {
    case 'avatar':
      return <AvatarStep {...common} />
    case 'roles':
      return <RoleSelectStep {...common} />
    case 'student':
    case 'founder':
    case 'professional':
    case 'freelancer':
      return <RoleDetailsStep role={step} values={{}} setValues={noop} onBack={noop} onNext={noop} total={5} />
    case 'interests':
      return <InterestsStep {...common} />
    case 'communities':
      return <JoinCommunitiesStep {...common} />
    case 'done':
      return <AllSetStep onBack={noop} onFinish={noop} />
    default:
      return <NameStep {...common} />
  }
}
