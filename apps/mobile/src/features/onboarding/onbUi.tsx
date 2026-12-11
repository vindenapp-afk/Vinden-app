import { useState, type ReactNode } from 'react'
import { Modal, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Circle, Path } from 'react-native-svg'
import { Box, Text } from '../../ui'
import { VindenProvider as HatchProvider } from '../../brand/VindenProvider'
import { BRAND } from '../../brand/palette'
import { T } from '../../brand/tokens'
import { PillButton } from '../auth/authUi'

/**
 * Shared layout for the onboarding steps, measured against the Figma export
 * (Onboarding/*.png — 393pt frames @2x, px ÷ 2 = pt; the iOS status area is
 * 59pt so "offset from safe-area top" = design y − 59).
 *   header: back arrow + 20pt title, optional "Skip »" chip · 5-segment progress
 *   (8pt tall, 12pt gaps, 45pt below the safe top) · 16pt side margins ·
 *   40pt pill CTA pinned to the bottom.
 */
export const ONB = {
  side: 16,
  control: 39,
  ctaHeight: 40,
  blue: BRAND.blue,
  dark: T.ink,
  muted: T.ink2,
  subtle: T.ink3,
  border: T.line,
  chipBg: T.surface,
  chipBorder: T.line,
  chipSelectedBg: T.accentSoft,
  chipSelectedBorder: T.accent,
} as const

// ── icons ────────────────────────────────────────────────────────────────
const ARROW_LEFT =
  'M17.8201 11H8.36005L12.5901 6.77004C12.7191 6.57566 12.7762 6.34225 12.7513 6.11023C12.7265 5.87822 12.6212 5.6622 12.4539 5.49959C12.2865 5.33698 12.0676 5.23802 11.8349 5.21984C11.6023 5.20166 11.3706 5.2654 11.1801 5.40004L5.24005 11.34C5.08289 11.5238 4.99763 11.7583 5.00005 12C5.00031 12.1341 5.02751 12.2667 5.08005 12.39C5.12879 12.5092 5.2001 12.6179 5.29005 12.71L11.23 18.65C11.4184 18.837 11.6732 18.9415 11.9386 18.9406C12.2039 18.9397 12.4581 18.8333 12.6451 18.645C12.832 18.4567 12.9365 18.2019 12.9356 17.9365C12.9347 17.6711 12.8284 17.417 12.6401 17.23L8.36005 13H17.8201C18.0853 13 18.3396 12.8947 18.5272 12.7071C18.7147 12.5196 18.8201 12.2653 18.8201 12C18.8201 11.7348 18.7147 11.4805 18.5272 11.2929C18.3396 11.1054 18.0853 11 17.8201 11Z'

export const BackArrow = ({ size = 26 }: { size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d={ARROW_LEFT} fill={ONB.dark} stroke={ONB.dark} strokeWidth={0.6} />
  </Svg>
)
export const ChevronDown = ({ size = 16, color = '#60646c' }: { size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 16 16">
    <Path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
)
export const DoubleChevron = ({ size = 14, color = ONB.blue }: { size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 14 14">
    <Path d="M2.5 3l4 4-4 4M7.5 3l4 4-4 4" fill="none" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
)
export const SearchGlyph = ({ size = 15, color = '#80838d' }: { size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 20 20">
    <Circle cx={9} cy={9} r={6.2} fill="none" stroke={color} strokeWidth={1.5} />
    <Path d="M13.6 13.6L17 17" fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
  </Svg>
)
export const PinGlyph = ({ size = 15, color = '#80838d' }: { size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 20 20">
    <Path d="M10 18s5.5-5.2 5.5-9.3A5.5 5.5 0 0 0 4.5 8.7C4.5 12.8 10 18 10 18z" fill="none" stroke={color} strokeWidth={1.4} strokeLinejoin="round" />
    <Circle cx={10} cy={8.6} r={2} fill="none" stroke={color} strokeWidth={1.4} />
  </Svg>
)
export const CheckGlyph = ({ size = 12, color = '#ffffff' }: { size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 12 12">
    <Path d="M2.4 6.3l2.5 2.5 4.8-5.2" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
)

// ── screen shell ─────────────────────────────────────────────────────────
type OnbScreenProps = {
  title: string
  onBack?: () => void
  onSkip?: () => void
  current: number
  total?: number
  /** Gap between the progress bar and the content (pt). */
  contentTop?: number
  children: ReactNode
  cta?: { label: string; disabled?: boolean; onPress: () => void }
  /** Distance of the CTA above the bottom safe area (design: 48 on Name/Avatar, 16 elsewhere). */
  ctaBottom?: number
  /** Content is a ScrollView unless told otherwise. */
  scroll?: boolean
}

export function OnbScreen({ title, onBack, onSkip, current, total = 5, contentTop = 56, children, cta, ctaBottom = 16, scroll = true }: OnbScreenProps) {
  const insets = useSafeAreaInsets()
  const Body = scroll ? ScrollView : View
  return (
    <HatchProvider mode="light">
      <View style={{ flex: 1, backgroundColor: '#ffffff', paddingTop: insets.top }}>
        <View style={{ height: 28, marginHorizontal: ONB.side, flexDirection: 'row', alignItems: 'center' }}>
          {onBack ? (
            <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} style={{ width: 26, marginRight: 14 }}>
              <BackArrow />
            </Pressable>
          ) : (
            <View style={{ width: 0 }} />
          )}
          <Text style={{ flex: 1, fontSize: 19.5, lineHeight: 28, fontFamily: 'Graphik-Medium', color: ONB.dark }} numberOfLines={1}>
            {title}
          </Text>
          {onSkip ? (
            <Pressable
              hitSlop={{ top: 9, bottom: 9 }}
              onPress={onSkip}
              accessibilityRole="button"
              style={{ height: 27.5, borderRadius: 8, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#eef1fd' }}
            >
              <Text style={{ fontSize: 13, fontFamily: 'Graphik-Medium', color: ONB.blue }}>Skip</Text>
              <DoubleChevron />
            </Pressable>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 12, marginHorizontal: ONB.side, marginTop: 17 }}>
          {Array.from({ length: total }).map((_, i) => (
            <View key={i} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: i < current ? '#0090ff' : '#eff0f3' }} />
          ))}
        </View>

        <Body
          style={{ flex: 1 }}
          {...(scroll
            ? { keyboardShouldPersistTaps: 'handled' as const, contentContainerStyle: { paddingHorizontal: ONB.side, paddingTop: contentTop, paddingBottom: 24 } }
            : {})}
        >
          {scroll ? children : <View style={{ flex: 1, paddingHorizontal: ONB.side, paddingTop: contentTop }}>{children}</View>}
        </Body>

        {cta ? (
          <View style={{ paddingHorizontal: ONB.side, paddingTop: 8, paddingBottom: insets.bottom + ctaBottom }}>
            <PillButton label={cta.label} disabled={cta.disabled} onPress={cta.onPress} height={ONB.ctaHeight} />
          </View>
        ) : null}
      </View>
    </HatchProvider>
  )
}

// ── form atoms ───────────────────────────────────────────────────────────
export const fieldLabel = { fontSize: 16, lineHeight: 24, fontFamily: 'Graphik-Medium', color: ONB.dark } as const

export function Field({ label, children, style }: { label: string; children: ReactNode; style?: object }) {
  return (
    <View style={[{ gap: 9 }, style]}>
      <Text style={fieldLabel}>{label}</Text>
      {children}
    </View>
  )
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      hitSlop={{ top: 8, bottom: 8 }}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={{
        height: 28,
        paddingHorizontal: 8.5,
        borderRadius: 8,
        borderWidth: 1,
        justifyContent: 'center',
        backgroundColor: selected ? ONB.chipSelectedBg : ONB.chipBg,
        borderColor: selected ? ONB.chipSelectedBorder : ONB.chipBorder,
      }}
    >
      <Text style={{ fontSize: 13, color: selected ? ONB.blue : ONB.muted }}>{label}</Text>
    </Pressable>
  )
}

export function ChipWrap({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 10 }}>{children}</View>
}

/** Pill that looks like the design's dropdown; tapping opens a bottom sheet of options. */
export function SelectPill({ value, placeholder, options, onChange }: { value?: string; placeholder?: string; options: string[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        style={{
          height: ONB.control,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: ONB.border,
          paddingLeft: 16,
          paddingRight: 14,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: '#ffffff',
        }}
      >
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: value ? ONB.dark : ONB.subtle }}>
          {value || placeholder}
        </Text>
        <ChevronDown />
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#ffffff', borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingVertical: 8, maxHeight: '60%' }}>
            <ScrollView>
              {options.map((o) => (
                <Pressable
                  key={o}
                  onPress={() => {
                    onChange(o)
                    setOpen(false)
                  }}
                  style={{ paddingVertical: 14, paddingHorizontal: 20, flexDirection: 'row', justifyContent: 'space-between' }}
                >
                  <Text style={{ fontSize: 16, color: o === value ? ONB.blue : ONB.dark }}>{o}</Text>
                  {o === value ? <CheckGlyph color={ONB.blue} size={16} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </>
  )
}

export function Checkbox15({ checked }: { checked: boolean }) {
  return (
    <View
      style={{
        width: 16,
        height: 16,
        borderRadius: 3,
        borderWidth: checked ? 0 : 1,
        borderColor: '#c4c6cd',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: checked ? BRAND.blue : '#ffffff',
      }}
    >
      {checked ? <CheckGlyph size={12} /> : null}
    </View>
  )
}

export function RadioRow({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 19, height: 19, borderRadius: 8, borderWidth: 1, borderColor: selected ? ONB.blue : '#c4c6cd', alignItems: 'center', justifyContent: 'center' }}>
        {selected ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ONB.blue }} /> : null}
      </View>
      <Text style={{ fontSize: 16, color: ONB.dark }}>{label}</Text>
    </Pressable>
  )
}
