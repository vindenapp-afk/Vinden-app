/**
 * TextArea — multi-line input, mirrors the Hatch (Radix Themes) model.
 * size 1/2/3 (min-heights 48/64/80) × variant (surface/soft).
 * Spec: specs/atoms/text-area.md
 */
import React, { useState } from 'react';
import { TextInput, TextInputProps } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from './Box';
import { Text } from './Text';

type Size = 1 | 2 | 3;
type Variant = 'surface' | 'soft';

export type TextAreaProps = Omit<TextInputProps, 'style' | 'multiline'> & {
  label?: string;
  helperText?: string;
  errorText?: string;
  size?: Size;
  variant?: Variant;
};

const MIN_HEIGHT: Record<Size, number> = { 1: 48, 2: 64, 3: 80 };
const FONT_SIZE: Record<Size, number> = { 1: 12, 2: 14, 3: 16 };

export function TextArea({
  label, helperText, errorText, size = 2, variant = 'surface',
  onFocus, onBlur, editable = true, ...rest
}: TextAreaProps) {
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
        borderRadius={2}
        padding={3}
        minHeight={MIN_HEIGHT[size]}
        style={{
          backgroundColor: base.bg,
          borderColor,
          opacity: editable ? 1 : theme.opacity.disabled,
        }}
      >
        <TextInput
          multiline
          textAlignVertical="top"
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

export default TextArea;
