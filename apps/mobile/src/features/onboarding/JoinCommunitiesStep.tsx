import { Image, Pressable, View, useWindowDimensions } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import { Text } from '../../ui'
import { OnbScreen, CheckGlyph, ONB } from './onbUi'
import { ONBOARDING_COMMUNITIES, type OnboardingCommunity } from '../../data/onboardingData'
import type { StepProps } from './types'

const PeopleIcon = ({ color = ONB.muted, size = 18 }: { color?: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 20 20">
    <Circle cx={7.5} cy={6.5} r={3} fill="none" stroke={color} strokeWidth={1.4} />
    <Path d="M2 16c.5-3 2.7-4.6 5.5-4.6S12.5 13 13 16" fill="none" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
    <Circle cx={14.5} cy={5.5} r={2.2} fill="none" stroke={color} strokeWidth={1.3} />
    <Path d="M14.5 11.6c2 .4 3.2 1.8 3.5 4.4" fill="none" stroke={color} strokeWidth={1.3} strokeLinecap="round" />
  </Svg>
)

const LiveIcon = () => (
  <Svg width={18} height={18} viewBox="0 0 20 20">
    <Circle cx={10} cy={10} r={2.2} fill="#30a46c" />
    <Path d="M6 6a5.7 5.7 0 0 0 0 8M14 6a5.7 5.7 0 0 1 0 8M3.5 3.5a9.2 9.2 0 0 0 0 13M16.5 3.5a9.2 9.2 0 0 1 0 13" fill="none" stroke="#30a46c" strokeWidth={1.3} strokeLinecap="round" />
  </Svg>
)

function TinyAvatars() {
  const colors = ['#0a75a6', '#d21673', '#996206']
  return (
    <View style={{ flexDirection: 'row' }}>
      {colors.map((c, i) => (
        <View key={c} style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c, borderWidth: 1.5, borderColor: '#ffffff', marginLeft: i === 0 ? 0 : -7 }} />
      ))}
    </View>
  )
}

/**
 * Card proportions measured from the frame (pt): header image (photo + badge,
 * cut from the Figma frame) · title 20 · description 12/16 · stats · tags 20 ·
 * social row · 39.5pt pill button, with 16pt inner padding.
 */
function CommunityCard({ c, joined, onToggle }: { c: OnboardingCommunity; joined: boolean; onToggle: () => void }) {
  // Card inner width = screen − 2×16 margins − 2×1.5 border; the header image keeps its 521:198 shape.
  const { width } = useWindowDimensions()
  const inner = width - 32 - 3
  return (
    <View style={{ borderRadius: 8, borderWidth: 1.5, borderColor: c.color + '4d', backgroundColor: '#ffffff', overflow: 'hidden' }}>
      <Image source={c.photo} style={{ width: inner, height: (inner * 198) / 521 }} resizeMode="stretch" />
      <View style={{ paddingHorizontal: 16, paddingBottom: 16.5 }}>
        <Text style={{ fontSize: 19.5, lineHeight: 28, fontFamily: 'Graphik-Semibold', color: ONB.dark, marginTop: 5 }}>{c.name}</Text>
        <Text style={{ fontSize: 12, lineHeight: 16, color: '#33363c', marginTop: 5 }}>{c.description}</Text>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 13 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <PeopleIcon />
            <Text style={{ fontSize: 14, color: ONB.muted }}>{c.members}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <LiveIcon />
            <Text style={{ fontSize: 14, color: ONB.muted }}>{c.live}</Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10.5 }}>
          {c.tags.map((t) => (
            <View key={t} style={{ height: 20, paddingHorizontal: 10, borderRadius: 8, backgroundColor: ONB.chipBg, borderWidth: 1, borderColor: ONB.chipBorder, justifyContent: 'center' }}>
              <Text style={{ fontSize: 12, color: ONB.subtle }}>{t}</Text>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 20.5 }}>
          <TinyAvatars />
          <Text style={{ fontSize: 12, color: '#33363c' }}>{c.socialProof}</Text>
        </View>

        <Pressable
          hitSlop={{ top: 3, bottom: 3 }}
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityLabel={(joined ? 'Leave ' : 'Join ') + c.name}
          style={{
            marginTop: 25.5,
            height: 39.5,
            borderRadius: 6,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            backgroundColor: joined ? '#ffffff' : c.color,
            borderWidth: joined ? 1.5 : 0,
            borderColor: c.color,
          }}
        >
          {joined ? <CheckGlyph color={c.color} size={15} /> : <PeopleIcon color="#ffffff" size={20} />}
          <Text style={{ fontSize: 16, fontFamily: 'Graphik-Medium', color: joined ? c.color : '#ffffff' }}>{joined ? 'Joined' : 'Join Community'}</Text>
        </Pressable>
      </View>
    </View>
  )
}

/**
 * Figma: Onboarding/Join Communities/Join Communities.png (progress 4 of 5).
 * Note: selections use the mock community catalog (not real UUIDs), so
 * AuthProvider.finishOnboarding's UUID check drops them before POSTing — same
 * (cosmetic-for-now) limitation as the web app; see data/onboardingData.ts.
 */
export default function JoinCommunitiesStep({ data, setData, onBack, onNext, onSkip, total }: StepProps) {
  const toggle = (id: string) => {
    const joined = data.communities.includes(id) ? data.communities.filter((c) => c !== id) : [...data.communities, id]
    setData({ ...data, communities: joined })
  }

  return (
    <OnbScreen
      title="Join communities"
      onBack={onBack}
      onSkip={onSkip ?? onNext}
      current={4}
      total={total}
      contentTop={24}
      cta={{ label: 'Continue', onPress: onNext }}
    >
      <View style={{ gap: 16 }}>
        {ONBOARDING_COMMUNITIES.map((c) => (
          <CommunityCard key={c.id} c={c} joined={data.communities.includes(c.id)} onToggle={() => toggle(c.id)} />
        ))}
      </View>
    </OnbScreen>
  )
}
