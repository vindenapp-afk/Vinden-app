import { Image, View } from 'react-native'
import { Text } from '@hatch/ui'
import { OnbScreen, ONB } from './onbUi'

/**
 * Figma: Onboarding/Youre all set/Youre all set.png (progress 5 of 5). The
 * artwork (plant + globe in a pale-blue disc) is the real illustration cut
 * from the frame — 361pt wide, left-aligned with the content margins.
 */
export default function AllSetStep({ onBack, onFinish }: { onBack?: () => void; onFinish: () => void }) {
  return (
    <OnbScreen
      title="You’re all set!"
      onBack={onBack}
      current={5}
      contentTop={55}
      cta={{ label: 'Let’s start', onPress: onFinish }}
    >
      <View style={{ alignItems: 'center' }}>
        {/* eslint-disable-next-line @typescript-eslint/no-require-imports */}
        <Image source={require('../../../assets/onboarding/allset.png')} style={{ width: 373, height: 365 }} resizeMode="contain" />
      </View>
      <Text style={{ fontSize: 23.3, lineHeight: 30, fontFamily: 'Graphik-Semibold', color: ONB.dark, textAlign: 'center', marginTop: 39.5 }}>
        Welcome to Your New Beginning
      </Text>
      <Text style={{ fontSize: 14, lineHeight: 20, color: ONB.dark, textAlign: 'center', marginTop: 11.5, paddingHorizontal: 4 }}>
        Start exploring communities, events, and opportunities made just for you. Your journey starts here.
      </Text>
    </OnbScreen>
  )
}
