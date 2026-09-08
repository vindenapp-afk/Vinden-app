/**
 * Checkbox — single check control, mirrors the Hatch (Radix Themes) model.
 * size × variant × status(unchecked/checked/indeterminate). Pure control (no
 * built-in label) — compose with Text for labelled rows.
 * Spec: specs/atoms/checkbox.md
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from './Box';
import { Icon } from './Icon';

type Size = 1 | 2 | 3;
type Variant = 'surface' | 'soft';

export type CheckboxProps = {
  checked?: boolean;
  indeterminate?: boolean;
  onValueChange?: (checked: boolean) => void;
  size?: Size;
  variant?: Variant;
  disabled?: boolean;
  accessibilityLabel: string;
};

const BOX: Record<Size, number> = { 1: 14, 2: 16, 3: 20 };
const RADIUS: Record<Size, 1 | 2> = { 1: 1, 2: 2, 3: 2 };

export function Checkbox({
  checked = false, indeterminate = false, onValueChange,
  size = 2, variant = 'surface', disabled = false, accessibilityLabel,
}: CheckboxProps) {
  const theme = useTheme<Theme>();
  const box = BOX[size];
  const active = checked || indeterminate;
  const c = active
    ? theme.controlColors.accent[variant === 'soft' ? 'soft' : 'solid']
    : theme.controlColors.neutral.surface;

  return (
    <Pressable
      onPress={() => onValueChange?.(!checked)}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: indeterminate ? 'mixed' : checked, disabled }}
    >
      {({ pressed }) => (
        <Box
          minWidth={44}
          minHeight={44}
          alignItems="center"
          justifyContent="center"
          style={{ opacity: disabled ? theme.opacity.disabled : pressed ? theme.opacity.pressed : 1 }}
        >
          <Box
            width={box}
            height={box}
            borderWidth={1}
            borderRadius={RADIUS[size]}
            alignItems="center"
            justifyContent="center"
            style={{ backgroundColor: c.bg, borderColor: active ? c.border : theme.colors.border }}
          >
            {active ? (
              <Icon name={indeterminate ? 'minus' : 'check'} size="sm" tint={c.fg} />
            ) : null}
          </Box>
        </Box>
      )}
    </Pressable>
  );
}

export default Checkbox;
