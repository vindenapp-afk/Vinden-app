import type { ReactNode } from 'react'
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@shopify/restyle'
import { Box, Text } from '@hatch/ui'
import { VindenProvider as HatchProvider } from '../../brand/VindenProvider'
import { BRAND } from '../../brand/palette'
import { T } from '../../brand/tokens'
import type { Theme } from '@hatch/ui'

/**
 * Shared layout for the auth screens, measured against the Figma export
 * (Authentication/*.png — frames are 393pt wide @2x, so px ÷ 2 = pt).
 *   side margin 16 · field/button height 39 · logo tile ≈49pt, top ≈41pt below
 *   the status-bar area · title centre ≈177pt from the frame top.
 * Type is sized for Inter (≈7% wider than the design's Graphik).
 */
export const AUTH = {
  side: 16,
  controlHeight: 39,
  logo: 65, // image box; the visible tile inside is ≈49pt
  topOffset: 36.5, // below the safe-area inset
} as const

export const AUTH_COLORS = {
  subtitle: T.ink2,
  subtle: T.ink3,
  link: BRAND.blue,
  errorText: '#e5484d',
  errorBorder: '#f1a5a8',
  filledBg: '#fafafa',
  disabledText: '#b4b6c2',
  successBg: '#46aa3b',
} as const

type AuthScreenProps = {
  title: string
  /** Lines under the title. Wrap emphasised words (e.g. the email) in <Text color="text">. */
  subtitle?: ReactNode
  /** Larger header used by "Reset Password": bigger title, taller subtitle. */
  large?: boolean
  /** Tighter 13/16 subtitle (Account Verified frame). */
  compactSubtitle?: boolean
  children: ReactNode
  /** Node pinned to the bottom of the screen (e.g. the green "Let's Get Started" button). */
  footer?: ReactNode
}

/** Figma auth frames are light-only; nested provider pins light mode. */
export function AuthScreen({ title, subtitle, large, compactSubtitle, children, footer }: AuthScreenProps) {
  const insets = useSafeAreaInsets()
  return (
    <HatchProvider mode="light">
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#ffffff' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            paddingHorizontal: AUTH.side,
            paddingTop: insets.top + AUTH.topOffset,
            paddingBottom: footer ? insets.bottom + 48 : insets.bottom + 24,
          }}
        >
          <Box alignItems="center">
            <Image source={require('../../../assets/brand/vinden-sunrise.png')} accessibilityLabel="Vinden Sunrise" style={{ width: AUTH.logo, height: AUTH.logo, borderRadius: 8 }} />
            <Text
              style={{
                fontSize: large ? 24 : 20,
                lineHeight: 30,
                fontFamily: 'Graphik-Semibold',
                marginTop: large ? 11 : 1.5,
                letterSpacing: -0.1,
                textAlign: 'center',
              }}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                style={{
                  fontSize: large ? 16 : compactSubtitle ? 13 : 14,
                  lineHeight: large ? 24 : compactSubtitle ? 16 : 20,
                  color: large ? AUTH_COLORS.subtle : AUTH_COLORS.subtitle,
                  textAlign: 'center',
                  marginTop: large ? 2 : 5,
                  paddingHorizontal: large ? 0 : 10,
                }}
              >
                {subtitle}
              </Text>
            ) : null}
          </Box>
          <Box style={{ marginTop: large ? 44 : 40 }}>{children}</Box>
          {footer ? <Box style={{ flex: 1, justifyContent: 'flex-end' }}>{footer}</Box> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </HatchProvider>
  )
}

/** Pill "Continue"-style button: grey when disabled, brand blue (or green) when enabled. */
export function PillButton({
  label,
  disabled,
  onPress,
  tone = 'accent',
  height = AUTH.controlHeight,
}: {
  label: string
  disabled?: boolean
  onPress: () => void
  tone?: 'accent' | 'success'
  height?: number
}) {
  const theme = useTheme<Theme>()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        height,
        borderRadius: 6,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: disabled ? theme.colors.surfaceHover : tone === 'success' ? AUTH_COLORS.successBg : theme.colors.accent,
      }}
    >
      <Text style={{ fontSize: 16, fontFamily: 'Graphik-Medium', color: disabled ? AUTH_COLORS.disabledText : '#ffffff' }}>{label}</Text>
    </Pressable>
  )
}

/** Outlined, slightly-rounded "Sign in with …" button. */
export function ProviderButton({ label, icon, onPress, disabled }: { label: string; icon: ReactNode; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme<Theme>()
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        height: AUTH.controlHeight,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: '#ffffff',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {icon}
      <Text style={{ fontSize: 14, fontFamily: 'Graphik-Medium', color: theme.colors.textMuted }}>{label}</Text>
    </Pressable>
  )
}

/** Red helper text under a field. Takes 5.5pt + one 24pt line (matches the error frames). */
export function FieldError({ children }: { children: ReactNode }) {
  return (
    <Text style={{ fontSize: 14, lineHeight: 24, color: AUTH_COLORS.errorText, marginTop: 5.5 }}>{children}</Text>
  )
}

/** "Already have an account?  Login" style row — grey lead text, blue action. */
export function LinkRow({ lead, action, onPress, size = 12 }: { lead: string; action: string; onPress: () => void; size?: number }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
      {lead ? <Text style={{ fontSize: size, lineHeight: 24, color: AUTH_COLORS.subtle }}>{lead}</Text> : null}
      <Text style={{ fontSize: size, lineHeight: 24, color: AUTH_COLORS.link }}>{action}</Text>
    </Pressable>
  )
}
