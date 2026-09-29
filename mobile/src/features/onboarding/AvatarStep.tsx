import * as ImagePicker from 'expo-image-picker'
import { Image, Pressable } from 'react-native'
import { Box, Text, Button, Icon } from '@hatch/ui'
import { ScreenHeader } from '../../components/ScreenHeader'
import { StepProgress } from '../../components/StepProgress'
import { PRESET_AVATARS } from '../../data/onboardingData'
import type { StepProps } from './types'

// Port of frontend/src/features/onboarding/AvatarStep.jsx. The web version
// reads the picked file as a data: URL for persistence across reloads; native
// storage isn't volatile the same way, so this just keeps the picker's local
// file URI directly.
export default function AvatarStep({ data, setData, onBack, onNext, total }: StepProps) {
  const canContinue = !!data.avatar

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!perm.granted) return
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
      allowsEditing: true,
      aspect: [1, 1],
    })
    if (result.canceled || !result.assets?.[0]) return
    const asset = result.assets[0]
    setData({
      ...data,
      avatar: { type: 'upload', uri: asset.uri },
      avatarFile: { uri: asset.uri, name: asset.fileName || 'avatar.jpg', type: asset.mimeType || 'image/jpeg' },
    })
  }

  return (
    <Box flex={1} backgroundColor="bg">
      <ScreenHeader title="Add your profile picture" onBack={onBack} />
      <StepProgress total={total} current={2} />
      <Box flex={1} alignItems="center" paddingHorizontal={5}>
        <Box
          marginBottom={5}
          width={88}
          height={88}
          borderRadius="full"
          alignItems="center"
          justifyContent="center"
          overflow="hidden"
          style={{
            backgroundColor: data.avatar?.type === 'preset' ? data.avatar.color : '#e3f3ff',
          }}
        >
          {data.avatar?.type === 'upload' ? (
            <Image source={{ uri: data.avatar.uri }} style={{ width: 88, height: 88 }} />
          ) : !data.avatar ? (
            <Icon name="user" size="lg" color="accent" />
          ) : null}
        </Box>
        {!data.avatar && (
          <Text variant="caption" color="textMuted" style={{ marginTop: -16, marginBottom: 16 }}>
            Pick avatar
          </Text>
        )}

        <Box flexDirection="row" flexWrap="wrap" gap={3} width="100%" marginBottom={4}>
          {PRESET_AVATARS.map((a) => {
            const selected = data.avatar?.type === 'preset' && data.avatar.color === a.color
            return (
              <Pressable
                key={a.id}
                onPress={() => setData({ ...data, avatar: { type: 'preset', color: a.color } })}
                style={{ width: '15%', aspectRatio: 1 }}
              >
                <Box
                  width="100%"
                  height="100%"
                  borderRadius="full"
                  alignItems="center"
                  justifyContent="center"
                  borderWidth={selected ? 2 : 0}
                  style={{ backgroundColor: a.color, borderColor: '#2977ff' }}
                >
                  <Icon name="user" size="sm" tint="#ffffff" />
                </Box>
              </Pressable>
            )
          })}
        </Box>

        <Box flexDirection="row" alignItems="center" gap={3} width="100%" marginBottom={4}>
          <Box flex={1} height={1} backgroundColor="border" />
          <Text variant="caption" color="textMuted">or upload your photo</Text>
          <Box flex={1} height={1} backgroundColor="border" />
        </Box>

        <Button size={3} variant="surface" color="neutral" onPress={pickImage} leading={<Icon name="upload" size="sm" />}>
          Upload from device
        </Button>
      </Box>
      <Box paddingHorizontal={5} paddingBottom={5} paddingTop={4}>
        <Button size={4} disabled={!canContinue} onPress={onNext}>
          Continue
        </Button>
      </Box>
    </Box>
  )
}
