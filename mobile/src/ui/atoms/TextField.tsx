/**
 * TextField — single-line input, mirrors the Hatch (Radix Themes) model.
 * size 1/2/3 (heights 24/32/40) × variant (surface/soft). Border: neutral by
 * default, accent on focus, error (danger) when errorText is set.
 * Spec: specs/atoms/text-field.md
 */
import React, { useState } from 'react';
import { TextInput, TextInputProps } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from './Box';
import { Text } from './Text';

type Size = 1 | 2 | 3;
type Variant = 'surface' | 'soft';

export type TextFieldProps = Omit<TextInputProps, 'style'> & {
  label?: string;
  helperText?: string;
  errorText?: string;
  size?: Size;
  variant?: Variant;
};

const HEIGHT: Record<Size, number> = { 1: 24, 2: 32, 3: 40 };
const RADIUS: Record<Size, 1 | 2 | 3> = { 1: 1, 2: 2, 3: 3 };
const FONT_SIZE: Record<Size, number> = { 1: 12, 2: 14, 3: 16 };

export function TextField({
  label, helperText, errorText, size = 2, variant = 'surface',
  onFocus, onBlur, editable = true, ...rest
}: TextFieldProps) {
  const theme = useTheme<Theme>();
  const [focused, setFocused] = useState(false);
  const hasError = !!errorText;
  const base = theme.controlColors.neutral[variant];

  const borderColor = hasError
    ? theme.colors.danger
    : focused
      ? theme.controlColors.accent.solid.bg
      : base.border;

  return (
    <Box gap={2}>
      {label ? <Text variant="label" color="text">{label}</Text> : null}
      <Box
        borderWidth={1}
        borderRadius={RADIUS[size]}
        paddingHorizontal={3}
        minHeight={HEIGHT[size]}
        justifyContent="center"
        style={{
          backgroundColor: base.bg,
          borderColor,
          opacity: editable ? 1 : theme.opacity.disabled,
        }}
      >
        <TextInput
          editable={editable}
          placeholderTextColor={theme.colors.textSubtle}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          accessibilityLabel={label}
          style={{ fontSize: FONT_SIZE[size], color: theme.colors.text, padding: 0 }}
          {...rest}
        />
      </Box>
      {hasError ? (
        <Text variant="caption" color="dangerText">{errorText}</Text>
      ) : helperText ? (
        <Text variant="caption" color="textMuted">{helperText}</Text>
      ) : null}
    </Box>
  );
}

export default TextField;
