import { useEffect, useState } from 'react'
import { useAuth } from '../../state/AuthProvider.jsx'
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

const phases = ['name', 'avatar', 'roles', 'role-detail', 'interests', 'communities', 'done']

// The draft is kept in sessionStorage (this tab only, per account), so a
// reload in the middle of onboarding resumes where the user was.
const draftKey = (userId) => `hatch:onboarding-draft:${userId}`

function dataUrlToFile(src) {
  const [head, body] = String(src).split(',')
  const type = /data:([^;]+)/.exec(head)?.[1] || 'image/png'
  const bin = atob(body)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new File([bytes], `avatar.${type.split('/')[1] || 'png'}`, { type })
}

function readDraft(userId) {
  if (!userId) return null
  try {
    const raw = window.sessionStorage.getItem(draftKey(userId))
    if (!raw) return null
    const draft = JSON.parse(raw)
    if (!phases.includes(draft.phase) || !draft.data) return null
    const data = { ...initialData, ...draft.data }
    // The uploaded photo is stored as its data: URL; rebuild the File that
    // finishOnboarding uploads.
    if (data.avatar?.type === 'upload') {
      try {
        data.avatarFile = dataUrlToFile(data.avatar.src)
      } catch {
        data.avatar = null
      }
    }
    // Without a photo the avatar step must be shown again.
    const phase = !data.avatar && phases.indexOf(draft.phase) > 1 ? 'avatar' : draft.phase
    return { phase, roleIndex: Number(draft.roleIndex) || 0, data }
  } catch {
    return null
  }
}

function writeDraft(userId, draft) {
  if (!userId) return
  const { avatarFile: _file, ...data } = draft.data
  const save = (d) => window.sessionStorage.setItem(draftKey(userId), JSON.stringify({ ...draft, data: d }))
  try {
    save(data)
  } catch {
    // A large photo can exceed the storage quota: keep the rest.
    try {
      save({ ...data, avatar: data.avatar?.type === 'upload' ? null : data.avatar })
    } catch {
      /* storage unavailable: nothing is kept */
    }
  }
}

export default function OnboardingFlow({ onComplete }) {
  const { user } = useAuth()
  const userId = user?.id
  const [draft] = useState(() => readDraft(userId))
  const [phase, setPhase] = useState(draft?.phase ?? 'name') // name | avatar | roles | role-detail | interests | communities | done
  const [roleIndex, setRoleIndex] = useState(draft?.roleIndex ?? 0)
  const [data, setData] = useState(draft?.data ?? initialData)

  useEffect(() => {
    writeDraft(userId, { phase, roleIndex, data })
  }, [userId, phase, roleIndex, data])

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
