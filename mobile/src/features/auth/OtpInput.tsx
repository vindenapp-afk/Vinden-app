import { type ComponentRef, useRef, useState } from 'react'
import { TextInput } from 'react-native'
import { useTheme } from '@shopify/restyle'
import { Box } from '@hatch/ui'
import type { Theme } from '@hatch/ui'
import { AUTH_COLORS } from './authUi'

export const OTP_DIGITS = 6

/**
 * Digit-array state + auto-advance/backspace focus handling shared by
 * VerifyOtpScreen and ResetPasswordScreen's OTP step. `onComplete` fires
 * once with the full code the instant the 6th digit lands.
 */
export function useOtpDigits(onComplete: (code: string) => void) {
  const [digits, setDigits] = useState<string[]>(Array(OTP_DIGITS).fill(''))
  const refs = useRef<(ComponentRef<typeof TextInput> | null)[]>([])

  const setDigit = (index: number, raw: string) => {
    const v = raw.replace(/[^0-9]/g, '').slice(-1)
    setDigits((prev) => {
      const next = [...prev]
      next[index] = v
      const code = next.join('')
      if (code.length === OTP_DIGITS) onComplete(code)
      return next
    })
    if (v && index < OTP_DIGITS - 1) refs.current[index + 1]?.focus()
  }

  const onKeyPress = (index: number, e: any) => {
    if (e.nativeEvent.key === 'Backspace' && !digits[index] && index > 0) {
      refs.current[index - 1]?.focus()
    }
  }

  const reset = () => {
    setDigits(Array(OTP_DIGITS).fill(''))
    refs.current[0]?.focus()
  }

  return { digits, setDigit, onKeyPress, reset, refs, code: digits.join('') }
}

export function OtpBox({ value, hasError, inputRef, ...rest }: {
  value: string
  hasError: boolean
  inputRef: (el: ComponentRef<typeof TextInput> | null) => void
  onChangeText: (v: string) => void
  onKeyPress: (e: any) => void
}) {
  const theme = useTheme<Theme>()
  // Figma: six equal pills, 40pt tall with an 8pt gap; a grey "0" placeholder
  // in each empty box; the error state only tints the border.
  return (
    <Box
      flex={1}
      borderRadius="full"
      borderWidth={1}
      alignItems="center"
      justifyContent="center"
      style={{ height: 40, borderColor: hasError ? AUTH_COLORS.errorBorder : theme.colors.border }}
    >
      <TextInput
        ref={inputRef}
        value={value}
        maxLength={1}
        placeholder="0"
        placeholderTextColor="#9a9ca6"
        keyboardType="number-pad"
        textAlign="center"
        style={{ fontSize: 17, color: theme.colors.text, width: '100%', padding: 0, textAlign: 'center', ...({ outlineStyle: 'none' } as object) }}
        {...rest}
      />
    </Box>
  )
}

export function OtpBoxRow({ digits, refs, hasError, setDigit, onKeyPress }: {
  digits: string[]
  refs: React.MutableRefObject<(ComponentRef<typeof TextInput> | null)[]>
  hasError: boolean
  setDigit: (index: number, v: string) => void
  onKeyPress: (index: number, e: any) => void
}) {
  return (
    <Box flexDirection="row" style={{ gap: 8 }}>
      {digits.map((d, i) => (
        <OtpBox
          key={i}
          value={d}
          hasError={hasError}
          inputRef={(el) => { refs.current[i] = el }}
          onChangeText={(v) => setDigit(i, v)}
          onKeyPress={(e) => onKeyPress(i, e)}
        />
      ))}
    </Box>
  )
}
