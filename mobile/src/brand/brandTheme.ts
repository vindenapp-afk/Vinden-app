import { theme, type Theme } from '../ui/theme/theme'
import { darkTheme } from '../ui/theme/darkTheme'
import { BRAND } from './palette'

/**
 * Vinden brand colours laid over the UI kit's light and dark themes. Pure data
 * (no React), so scripts/check-contrast.mjs checks exactly what the app renders.
 */
export function branded(base: Theme, dark: boolean): Theme {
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

export const lightTheme = branded(theme, false)
export const darkBrandTheme = branded(darkTheme, true)
