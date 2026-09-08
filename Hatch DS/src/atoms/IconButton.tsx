/**
 * IconButton — square icon action, mirrors the Hatch (Radix Themes) model.
 * variant × color × size. Defaults to a ghost/neutral tappable icon.
 * Optional `count` renders a trailing count (app pattern, e.g. like counts).
 * Spec: specs/atoms/icon-button.md
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import type { ControlColor, ControlVariant } from '../theme/controlColors';
import { Box } from './Box';
import { Text } from './Text';
import { Icon, IconName } from './Icon';

type Size = 1 | 2 | 3 | 4;

export type IconButtonProps = {
  name: IconName;
  /** Required — an icon-only control must announce its purpose. */
  accessibilityLabel: string;
  onPress?: () => void;
  variant?: ControlVariant;
  color?: ControlColor;
  size?: Size;
  count?: number;
  disabled?: boolean;
};

const SIZE: Record<Size, { box: number; icon: 'sm' | 'md' | 'lg'; radius: 1 | 2 | 3 }> = {
  1: { box: 24, icon: 'sm', radius: 1 },
  2: { box: 32, icon: 'md', radius: 2 },
  3: { box: 40, icon: 'md', radius: 2 },
  4: { box: 48, icon: 'lg', radius: 3 },
};

export function IconButton({
  name, accessibilityLabel, onPress,
  variant = 'ghost', color = 'neutral', size = 2, count, disabled,
}: IconButtonProps) {
  const theme = useTheme<Theme>();
  const c = theme.controlColors[color][variant];
  const s = SIZE[size];
  const hasCount = typeof count === 'number' && count > 0;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
    >
      {({ pressed }) => (
        <Box
          flexDirection="row"
          alignItems="center"
          justifyContent="center"
          gap={2}
          borderWidth={1}
          borderRadius={s.radius}
          minHeight={Math.max(s.box, 44)}
          minWidth={hasCount ? undefined : Math.max(s.box, 44)}
          paddingHorizontal={hasCount ? 2 : 0}
          style={{
            backgroundColor: c.bg,
            borderColor: c.border,
            opacity: disabled ? theme.opacity.disabled : pressed ? theme.opacity.pressed : 1,
          }}
        >
          <Icon name={name} size={s.icon} tint={c.fg} />
          {hasCount ? <Text variant="caption" style={{ color: c.fg }}>{count}</Text> : null}
        </Box>
      )}
    </Pressable>
  );
}

export default IconButton;
