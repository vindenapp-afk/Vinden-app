import { useRef } from 'react'
import { Flex, Text, Button, Grid, Box, Separator } from '@radix-ui/themes'
import { PersonIcon, EyeOpenIcon } from '@radix-ui/react-icons'
import PhoneShell from '../../components/PhoneShell.jsx'
import ScreenHeader from '../../components/ScreenHeader.jsx'
import StepProgress from '../../components/StepProgress.jsx'
import { PRESET_AVATARS, avatarSpriteStyle } from '../../data/mockData.js'

export default function AvatarStep({ data, setData, onBack, onNext, total }) {
  const fileRef = useRef(null)
  const canContinue = !!data.avatar

  const handleFile = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    // A data: URL (rather than URL.createObjectURL) is what actually
    // survives being written to localStorage via usePersistedState and read
    // back after a reload — an object URL is revoked by the browser the
    // moment this tab's document unloads, so a persisted blob: URL silently
    // stops rendering (see README's tenth-pass note).
    const reader = new FileReader()
    reader.onload = () => {
      // `avatarFile` is the real File — finishOnboarding uploads it to storage
      // and sends the resulting avatarMediaId. `src` is only the local preview.
      setData({ ...data, avatar: { type: 'upload', src: reader.result }, avatarFile: file })
    }
    reader.readAsDataURL(file)
  }

  return (
    <PhoneShell>
      <ScreenHeader title="Add your profile picture" onBack={onBack} />
      <StepProgress total={total} current={2} />
      <Flex direction="column" align="center" px="5" flexGrow="1">
        <Box
          mb="5"
          style={{
            width: 88,
            height: 88,
            borderRadius: '50%',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'column',
            ...(data.avatar?.type === 'upload'
              ? { background: `center/cover url(${data.avatar.src})` }
              : data.avatar?.type === 'preset'
                ? { ...avatarSpriteStyle(data.avatar.col, data.avatar.row), backgroundColor: data.avatar.color }
                : { background: 'var(--accent-3)' }),
          }}
        >
          {!data.avatar && <PersonIcon width="28" height="28" style={{ color: 'var(--accent-9)' }} />}
        </Box>
        {!data.avatar && <Text size="2" color="gray" mt="-4" mb="4">Pick avatar</Text>}

        <Grid columns="6" gap="3" width="100%" mb="4">
          {PRESET_AVATARS.map((a, i) => (
            <button
              type="button"
              key={a.id}
              className="tap-target"
              aria-label={`Preset avatar ${i + 1}`}
              aria-pressed={data.avatar?.type === 'preset' && data.avatar.id === a.id}
              onClick={() => setData({ ...data, avatar: { type: 'preset', id: a.id, color: a.color, col: a.col, row: a.row } })}
              style={{
                border: 0,
                padding: 0,
                cursor: 'pointer',
                width: '100%',
                aspectRatio: '1',
                borderRadius: '50%',
                backgroundColor: a.color,
                ...avatarSpriteStyle(a.col, a.row),
                outline: data.avatar?.type === 'preset' && data.avatar.id === a.id ? '2px solid var(--accent-9)' : 'none',
                outlineOffset: 2,
              }}
            />
          ))}
        </Grid>

        <Flex align="center" gap="3" width="100%" mb="4">
          <Separator style={{ flex: 1 }} />
          <Text size="2" color="gray">or upload your photo</Text>
          <Separator style={{ flex: 1 }} />
        </Flex>

        <Button size="3" variant="outline" style={{ width: '100%' }} onClick={() => fileRef.current?.click()}>
          <EyeOpenIcon /> Upload from device
        </Button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={handleFile} />
      </Flex>
      <Flex px="5" pb="5" pt="4">
        <Button size="3" style={{ width: '100%' }} disabled={!canContinue} onClick={onNext}>
          Continue
        </Button>
      </Flex>
    </PhoneShell>
  )
}
