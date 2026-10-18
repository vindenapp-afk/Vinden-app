import type { ReactNode } from 'react'
import { useColorScheme } from 'react-native'
import { ThemeProvider } from '@shopify/restyle'
import { theme, darkTheme, type Theme } from '@hatch/ui'
import { BRAND } from './palette'

function branded(base: Theme, dark: boolean): Theme {
  const accent = dark ? '#79B4FF' : BRAND.blue
  const accentText = dark ? '#B8D7FF' : BRAND.blueHover
  const subtle = dark ? '#122B50' : BRAND.blueSoft
  const onAccent = dark ? BRAND.navy : '#ffffff'
  return {
    ...base,
    colors: { ...base.colors, text: dark ? '#ffffff' : BRAND.navy, accent, accentHover: dark ? '#9BC8FF' : BRAND.blueHover, accentSubtle: subtle, accentText, onAccent },
    controlColors: { ...base.controlColors, accent: {
      solid: { bg: accent, fg: onAccent, border: accent },
      soft: { bg: subtle, fg: accentText, border: 'transparent' },
      surface: { bg: base.colors.surface, fg: accentText, border: base.colors.border },
      outline: { bg: 'transparent', fg: accentText, border: accent },
      ghost: { bg: 'transparent', fg: accentText, border: 'transparent' },
    } },
  }
}
const light = branded(theme, false)
const dark = branded(darkTheme, true)

/** App-owned branding; the reusable design-system primitives stay unchanged. */
export function VindenProvider({ children, mode }: { children: ReactNode; mode?: 'light' | 'dark' }) {
  const scheme = useColorScheme()
  return <ThemeProvider theme={(mode ?? scheme) === 'dark' ? dark : light}>{children}</ThemeProvider>
}
