import type { ReactNode } from 'react'
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@shopify/restyle'
import { Box, Text, HatchProvider } from '@hatch/ui'
import type { Theme } from '@hatch/ui'

/**
 * Shared layout for the auth screens, measured against the Figma export
 * (Authentication/*.png — frames are 393pt wide @2x, so px ÷ 2 = pt).
 *   side margin 16 · field/button height 39 · logo tile ≈49pt, top ≈41pt below
 *   the status-bar area · title centre ≈177pt from the frame top.
 */
export const AUTH = {
  side: 16,
  controlHeight: 39,
  logo: 65, // image box; the visible tile inside is ≈49pt
  topOffset: 36.5, // below the safe-area inset
  labelSize: 17,
  inputSize: 17,
} as const

/** Figma auth frames are light-only; nested provider pins light mode. */
export function AuthScreen({ title, children }: { title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets()
  return (
    <HatchProvider mode="light">
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#ffffff' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: AUTH.side, paddingTop: insets.top + AUTH.topOffset, paddingBottom: insets.bottom + 24 }}
        >
          <Box alignItems="center">
            <Image source={require('../../../assets/auth/hatch-logo.png')} style={{ width: AUTH.logo, height: AUTH.logo }} />
            <Text style={{ fontSize: 20, lineHeight: 30, fontFamily: 'Graphik-Medium', marginTop: 1.5, letterSpacing: -0.1 }}>{title}</Text>
          </Box>
          <Box style={{ marginTop: 40 }}>{children}</Box>
        </ScrollView>
      </KeyboardAvoidingView>
    </HatchProvider>
  )
}

/** Pill "Continue"-style button: grey when disabled, brand blue when enabled. */
export function PillButton({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  const theme = useTheme<Theme>()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        height: AUTH.controlHeight,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: disabled ? theme.colors.surfaceHover : theme.colors.accent,
      }}
    >
      <Text style={{ fontSize: 16, fontFamily: 'Graphik-Medium', color: disabled ? '#b4b6c2' : '#ffffff' }}>{label}</Text>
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
