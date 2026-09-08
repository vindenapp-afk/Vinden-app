/**
 * CheckboxGroup — a set of independently-toggleable Checkbox options with
 * labels. Mirrors the Hatch (Radix Themes) model. Composed of: Checkbox, Text.
 * Spec: specs/components/checkbox-group.md
 */
import React from 'react';
import { Box } from '../atoms/Box';
import { Text } from '../atoms/Text';
import { Checkbox } from '../atoms/Checkbox';

type Size = 1 | 2 | 3;
type Variant = 'surface' | 'soft';

export type CheckboxGroupOption = { value: string; label: string };

export type CheckboxGroupProps = {
  options: CheckboxGroupOption[];
  value: string[];
  onChange: (value: string[]) => void;
  size?: Size;
  variant?: Variant;
  disabled?: boolean;
  accessibilityLabel?: string;
};

export function CheckboxGroup({
  options, value, onChange, size = 2, variant = 'surface', disabled = false, accessibilityLabel,
}: CheckboxGroupProps) {
  const toggle = (v: string) => {
    if (disabled) return;
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  };

  return (
    <Box gap={3} accessibilityLabel={accessibilityLabel}>
      {options.map((opt) => (
        <Box key={opt.value} flexDirection="row" alignItems="center" gap={2}>
          <Checkbox
            checked={value.includes(opt.value)}
            onValueChange={() => toggle(opt.value)}
            size={size}
            variant={variant}
            disabled={disabled}
            accessibilityLabel={opt.label}
          />
          <Text variant="body" color={disabled ? 'textSubtle' : 'text'}>{opt.label}</Text>
        </Box>
      ))}
    </Box>
  );
}

export default CheckboxGroup;
