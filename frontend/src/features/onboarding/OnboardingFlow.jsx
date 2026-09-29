import { useState } from 'react'
import NameStep from './NameStep.jsx'
import AvatarStep from './AvatarStep.jsx'
import RoleSelectStep from './RoleSelectStep.jsx'
import RoleDetailsStep from './RoleDetailsStep.jsx'
import InterestsStep from './InterestsStep.jsx'
import JoinCommunitiesStep from './JoinCommunitiesStep.jsx'
import AllSetStep from './AllSetStep.jsx'

const TOTAL_STEPS = 5 // matches the 5-segment progress bar used throughout the Figma flow

const initialData = {
  firstName: '',
  lastName: '',
  avatar: null,
  roles: [],
  roleDetails: {}, // { [roleId]: { ...fields } }
  interests: [],
  communities: [],
}

export default function OnboardingFlow({ onComplete }) {
  const [phase, setPhase] = useState('name') // name | avatar | roles | role-detail | interests | communities | done
  const [roleIndex, setRoleIndex] = useState(0)
  const [data, setData] = useState(initialData)

  const phases = ['name', 'avatar', 'roles', 'role-detail', 'interests', 'communities', 'done']
  const goNext = () => {
    const idx = phases.indexOf(phase)
    if (phase === 'role-detail' && roleIndex < data.roles.length - 1) {
      setRoleIndex((i) => i + 1)
      return
    }
    setPhase(phases[idx + 1])
  }
  const goBack = () => {
    const idx = phases.indexOf(phase)
    if (phase === 'role-detail' && roleIndex > 0) {
      setRoleIndex((i) => i - 1)
      return
    }
    setPhase(phases[Math.max(idx - 1, 0)])
  }

  switch (phase) {
    case 'name':
      return <NameStep data={data} setData={setData} onNext={goNext} total={TOTAL_STEPS} />

    case 'avatar':
      return <AvatarStep data={data} setData={setData} onBack={goBack} onNext={goNext} total={TOTAL_STEPS} />

    case 'roles':
      return (
        <RoleSelectStep
          data={data}
          setData={setData}
          onBack={goBack}
          onNext={() => {
            setRoleIndex(0)
            goNext()
          }}
          total={TOTAL_STEPS}
        />
      )

    case 'role-detail': {
      const roleId = data.roles[roleIndex]
      if (!roleId) {
        goNext()
        return null
      }
      const values = data.roleDetails[roleId] || {}
      return (
        <RoleDetailsStep
          role={roleId}
          values={values}
          setValues={(v) => setData({ ...data, roleDetails: { ...data.roleDetails, [roleId]: v } })}
          onBack={goBack}
          onNext={goNext}
          total={TOTAL_STEPS}
          current={4}
        />
      )
    }

    case 'interests':
      return (
        <InterestsStep data={data} setData={setData} onBack={goBack} onNext={goNext} onSkip={goNext} total={TOTAL_STEPS} current={5} />
      )

    case 'communities':
      return (
        <JoinCommunitiesStep data={data} setData={setData} onBack={goBack} onNext={goNext} onSkip={goNext} total={TOTAL_STEPS} />
      )

    case 'done':
      return <AllSetStep onBack={goBack} onFinish={() => onComplete(data)} />

    default:
      return null
  }
}
