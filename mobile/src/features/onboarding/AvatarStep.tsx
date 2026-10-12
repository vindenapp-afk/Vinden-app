import * as ImagePicker from 'expo-image-picker'
import { Image, Pressable, View } from 'react-native'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import { Text } from '@hatch/ui'
import { OnbScreen, ONB } from './onbUi'
import { AVATAR_GRID, PRESET_AVATARS } from '../../data/onboardingData'
import type { StepProps } from './types'

const DISC = 99

/** One illustrated avatar cropped out of the 6×4 sprite sheet. */
export function AvatarCell({ col, row, size }: { col: number; row: number; size: number }) {
  // The avatar disc is ~107px wide inside a 121px-wide sprite cell: scale by the disc so it fills the circle.
  const s = size / DISC
  const cx = col * AVATAR_GRID.cellW + AVATAR_GRID.cellW / 2
  const cy = row * AVATAR_GRID.cellH + AVATAR_GRID.cellH / 2
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
      <Image
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        source={require('../../../assets/onboarding/avatars.png')}
        style={{ position: 'absolute', left: size / 2 - cx * s, top: size / 2 - cy * s, width: AVATAR_GRID.sheetW * s, height: AVATAR_GRID.sheetH * s }}
      />
    </View>
  )
}

const PersonFrame = () => (
  <Svg width={46} height={46} viewBox="0 0 46 46">
    <Rect x={4} y={4} width={38} height={38} rx={9} fill="none" stroke="#8b8d98" strokeWidth={2.4} />
    <Circle cx={23} cy={19} r={6} fill="none" stroke="#8b8d98" strokeWidth={2.4} />
    <Path d="M11 39c1.5-6.5 6-9.5 12-9.5s10.5 3 12 9.5" fill="none" stroke="#8b8d98" strokeWidth={2.4} strokeLinecap="round" />
  </Svg>
)

const Paperclip = () => (
  <Svg width={20} height={20} viewBox="0 0 24 24">
    <Path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.6 17a1.7 1.7 0 0 1-2.4-2.4L14.5 7.3" fill="none" stroke={ONB.blue} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
)

/** Figma: Onboarding/Username/Create Username (2).png (progress 2 of 5). */
export default function AvatarStep({ data, setData, onBack, onNext, total }: StepProps) {
  const canContinue = !!data.avatar
  const avatar = data.avatar
  const selectedPreset =
    avatar?.type === 'preset' ? PRESET_AVATARS.find((a) => (avatar.id ? a.id === avatar.id : a.color === avatar.color)) : undefined

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!perm.granted) return
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: true, aspect: [1, 1] })
    if (result.canceled || !result.assets?.[0]) return
    const asset = result.assets[0]
    setData({
      ...data,
      avatar: { type: 'upload', uri: asset.uri },
      avatarFile: { uri: asset.uri, name: asset.fileName || 'avatar.jpg', type: asset.mimeType || 'image/jpeg' },
    })
  }

  return (
    <OnbScreen
      title="Add your profile picture"
      onBack={onBack}
      current={2}
      total={total}
      contentTop={56.5}
      ctaBottom={48}
      cta={{ label: 'Continue', disabled: !canContinue, onPress: onNext }}
    >
      {/* big preview circle — 120pt, light-blue ring */}
      <View style={{ alignItems: 'center' }}>
        <View
          style={{
            width: 120,
            height: 120,
            borderRadius: 60,
            borderWidth: 1.5,
            borderColor: '#99d0ff',
            backgroundColor: '#e3f2ff',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          {data.avatar?.type === 'upload' ? (
            <Image source={{ uri: data.avatar.uri }} style={{ width: 120, height: 120 }} />
          ) : selectedPreset ? (
            <AvatarCell col={selectedPreset.col} row={selectedPreset.row} size={120} />
          ) : (
            <>
              <PersonFrame />
              <Text style={{ fontSize: 15, color: ONB.subtle, marginTop: 6 }}>Pick avatar</Text>
            </>
          )}
        </View>
      </View>

      {/* 6×4 preset grid: 51pt circles, 8pt gaps, inset 8pt from the margins */}
      <View style={{ marginTop: 24.5, paddingHorizontal: 6, flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 8 }}>
        {PRESET_AVATARS.map((a) => {
          const selected = selectedPreset?.id === a.id
          return (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              accessibilityLabel={`Avatar ${a.id.replace('avatar-', '')}`}
              onPress={() => setData({ ...data, avatar: { type: 'preset', color: a.color, id: a.id }, avatarFile: undefined })}
              style={{ width: 51, height: 51, borderRadius: 26, borderWidth: selected ? 2 : 0, borderColor: '#2979ff' }}
            >
              <AvatarCell col={a.col} row={a.row} size={selected ? 47 : 51} />
            </Pressable>
          )
        })}
      </View>

      <View style={{ marginTop: 21.5, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: ONB.border }} />
        <Text style={{ fontSize: 15, lineHeight: 24, color: ONB.muted }}>or upload your photo</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: ONB.border }} />
      </View>

      <Pressable
        onPress={pickImage}
        accessibilityRole="button"
        style={{
          marginTop: 22.5,
          height: ONB.control,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: '#9aa8ef',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
        }}
      >
        <Paperclip />
        <Text style={{ fontSize: 16, fontFamily: 'Graphik-Medium', color: ONB.blue }}>Upload from device</Text>
      </Pressable>
    </OnbScreen>
  )
}
