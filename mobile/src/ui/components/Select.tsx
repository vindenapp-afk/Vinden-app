/**
 * Select — a single-choice dropdown field. Mirrors the Hatch (Radix Themes)
 * Select Trigger model. size 1/2/3 (heights 24/32/40). Reuses the internal
 * _FloatingPanel (positioning/backdrop) and MenuItem atom (option rows) —
 * the same infrastructure as DropdownMenu, since a Select is functionally a
 * menu bound to a single value.
 * Spec: specs/components/select.md
 */
import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from '../atoms/Box';
import { Text } from '../atoms/Text';
import { Icon } from '../atoms/Icon';
import { MenuItem } from '../atoms/MenuItem';
import { FloatingPanel } from './_FloatingPanel';

type Size = 1 | 2 | 3;
type Variant = 'surface' | 'soft';

export type SelectOption = { value: string; label: string };

export type SelectProps = {
  options: SelectOption[];
  value?: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  errorText?: string;
  size?: Size;
  variant?: Variant;
  disabled?: boolean;
};

const HEIGHT: Record<Size, number> = { 1: 24, 2: 32, 3: 40 };
const RADIUS: Record<Size, 1 | 2 | 3> = { 1: 1, 2: 2, 3: 3 };

export function Select({
  options, value, onValueChange, placeholder = 'Select…', label, errorText,
  size = 2, variant = 'surface', disabled = false,
}: SelectProps) {
  const theme = useTheme<Theme>();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  const base = theme.controlColors.neutral[variant];
  const borderColor = errorText ? theme.colors.danger : base.border;

  const trigger = (
    <Pressable disabled={disabled}>
      <Box
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        borderWidth={1}
        borderRadius={RADIUS[size]}
        paddingHorizontal={3}
        minHeight={HEIGHT[size]}
        style={{ backgroundColor: base.bg, borderColor, opacity: disabled ? theme.opacity.disabled : 1 }}
      >
        <Text variant="body" color={selected ? 'text' : 'textSubtle'}>
          {selected ? selected.label : placeholder}
        </Text>
        <Icon name="chevronDown" size="sm" color="textMuted" />
      </Box>
    </Pressable>
  );

  return (
    <Box gap={2}>
      {label ? <Text variant="label" color="text">{label}</Text> : null}
      <FloatingPanel trigger={trigger} triggerGesture="press" visible={open} onOpenChange={disabled ? () => {} : setOpen}>
        <Box backgroundColor="surface" borderWidth={1} borderColor="border" borderRadius={4} paddingVertical={1} minWidth={200} style={theme.shadows.md}>
          {options.map((opt) => (
            <MenuItem
              key={opt.value}
              label={opt.label}
              onPress={() => { onValueChange(opt.value); setOpen(false); }}
              size={2}
            />
          ))}
        </Box>
      </FloatingPanel>
      {errorText ? <Text variant="caption" color="dangerText">{errorText}</Text> : null}
    </Box>
  );
}

export default Select;
