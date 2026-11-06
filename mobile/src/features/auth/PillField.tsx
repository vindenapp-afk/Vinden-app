import { type ComponentRef, forwardRef, useState } from 'react'
import { Pressable, TextInput, type TextInputProps } from 'react-native'
import { useTheme } from '@shopify/restyle'
import { Box, Icon, type IconName } from '@hatch/ui'
import type { Theme } from '@hatch/ui'
import { AUTH_COLORS } from './authUi'
import { PencilSolidIcon, EyeIcon, EyeSlashIcon } from './AuthIcons'

// Figma's auth inputs are full pill shapes with a trailing icon — the shared
// TextField atom doesn't support either (fixed corner radius, no icon slot),
// so the auth screens (a fixed brand moment, not reused elsewhere) build
// their own. Shared here since Login, Create Account and Verify OTP all use it.
export type PillFieldProps = Omit<TextInputProps, 'style'> & {
  icon?: IconName
  iconAccessibilityLabel?: string
  onIconPress?: () => void
  hasError?: boolean
  /** Light-grey fill used by the password fields in the Create/Reset Password frames. */
  filled?: boolean
  /** Icon shown before the text (search / location fields). */
  leading?: React.ReactNode
}

export const PillField = forwardRef<ComponentRef<typeof TextInput>, PillFieldProps>(function PillField(
  { icon, iconAccessibilityLabel, onIconPress, hasError, filled, leading, ...rest },
  ref,
) {
  const theme = useTheme<Theme>()
  const [focused, setFocused] = useState(false)
  const borderColor = hasError ? AUTH_COLORS.errorBorder : focused ? theme.controlColors.accent.solid.bg : theme.colors.border

  return (
    <Box
      flexDirection="row"
      alignItems="center"
      borderWidth={1}
      borderRadius="full"
      paddingHorizontal={4}
      minHeight={39}
      style={{ borderColor, backgroundColor: filled ? AUTH_COLORS.filledBg : theme.colors.bg }}
    >
      {leading ? <Box style={{ marginRight: 9 }}>{leading}</Box> : null}
      <TextInput
        ref={ref}
        placeholderTextColor={theme.colors.textSubtle}
        onFocus={(e) => { setFocused(true); rest.onFocus?.(e) }}
        onBlur={(e) => { setFocused(false); rest.onBlur?.(e) }}
        style={{ flex: 1, fontSize: leading ? 15.5 : 17, color: theme.colors.text, padding: 0, paddingTop: 0, paddingBottom: 4, ...({ outlineStyle: 'none' } as object) }}
        {...rest}
      />
      {icon && onIconPress ? (
        <Pressable onPress={onIconPress} hitSlop={8} accessibilityLabel={iconAccessibilityLabel}>
          {icon === 'edit' ? <PencilSolidIcon size={17} /> : icon === 'eye' ? <EyeIcon size={18} /> : icon === 'eyeOff' ? <EyeSlashIcon size={18} /> : <Icon name={icon} size="sm" color="textMuted" />}
        </Pressable>
      ) : null}
    </Box>
  )
})

export default PillField
