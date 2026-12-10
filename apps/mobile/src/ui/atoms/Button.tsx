/**
 * Button — action control, mirrors the Hatch (Radix Themes) model.
 * variant × color × size × state. Colors come from theme.controlColors (the
 * variant engine); this file holds behaviour + layout only, no raw values.
 * Spec: specs/atoms/button.md
 */
import React from 'react';
import { Pressable, ActivityIndicator, PressableProps } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import type { ControlColor, ControlVariant } from '../theme/controlColors';
import { Box } from './Box';
import { Text } from './Text';

type Size = 1 | 2 | 3 | 4;

export type ButtonProps = Omit<PressableProps, 'children'> & {
  children: string;
  variant?: ControlVariant;
  color?: ControlColor;
  size?: Size;
  loading?: boolean;
  disabled?: boolean;
  leading?: React.ReactNode;
  accessibilityLabel?: string;
};

const SIZE: Record<Size, { height: number; px: 2 | 3 | 4 | 5; gap: 1 | 2; text: 'label' | 'bodyStrong' }> = {
  1: { height: 24, px: 2, gap: 1, text: 'label' },
  2: { height: 32, px: 3, gap: 2, text: 'label' },
  3: { height: 40, px: 4, gap: 2, text: 'bodyStrong' },
  4: { height: 48, px: 5, gap: 2, text: 'bodyStrong' },
};

export function Button({
  children, variant = 'solid', color = 'accent', size = 2,
  loading = false, disabled = false, leading, accessibilityLabel, ...rest
}: ButtonProps) {
  const theme = useTheme<Theme>();
  const c = theme.controlColors[color][variant];
  const s = SIZE[size];
  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? children}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      // Invisible padding up to a 44 px touch area; the visual size is unchanged.
      hitSlop={Math.max(8, Math.ceil((44 - s.height) / 2))}
      {...rest}
    >
      {({ pressed }) => (
        <Box
          flexDirection="row"
          alignItems="center"
          justifyContent="center"
          gap={s.gap}
          borderWidth={1}
          borderRadius="full"
          paddingHorizontal={s.px}
          minHeight={s.height}
          style={{
            backgroundColor: c.bg,
            borderColor: c.border,
            opacity: isDisabled ? theme.opacity.disabled : pressed ? theme.opacity.pressed : 1,
          }}
        >
          {loading ? (
            <ActivityIndicator color={c.fg} />
          ) : (
            <>
              {leading}
              <Text variant={s.text} style={{ color: c.fg }}>{children}</Text>
            </>
          )}
        </Box>
      )}
    </Pressable>
  );
}

export default Button;
