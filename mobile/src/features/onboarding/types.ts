import type { RoleId } from '../../data/onboardingData'

export type OnboardingAvatar = { type: 'upload'; uri: string } | { type: 'preset'; color: string; id?: string } | null

export type OnboardingData = {
  firstName: string
  lastName: string
  avatar: OnboardingAvatar
  avatarFile?: { uri: string; name: string; type: string }
  roles: RoleId[]
  roleDetails: Record<string, Record<string, unknown>>
  interests: string[]
  communities: string[]
}

export const initialOnboardingData: OnboardingData = {
  firstName: '',
  lastName: '',
  avatar: null,
  roles: [],
  roleDetails: {},
  interests: [],
  communities: [],
}

export type StepProps = {
  data: OnboardingData
  setData: (data: OnboardingData) => void
  onBack?: () => void
  onNext: () => void
  onSkip?: () => void
  total: number
  current?: number
}
