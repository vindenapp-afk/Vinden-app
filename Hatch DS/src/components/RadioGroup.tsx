/**
 * RadioGroup — a set of mutually-exclusive Radio options with labels.
 * Mirrors the Hatch (Radix Themes) model. Composed of: Radio, Text.
 * Spec: specs/components/radio-group.md
 */
import React from 'react';
import { Box } from '../atoms/Box';
import { Text } from '../atoms/Text';
import { Radio } from '../atoms/Radio';

type Size = 1 | 2 | 3;
type Variant = 'surface' | 'soft';

export type RadioGroupOption = { value: string; label: string };

export type RadioGroupProps = {
  options: RadioGroupOption[];
  value: string;
  onChange: (value: string) => void;
  size?: Size;
  variant?: Variant;
  disabled?: boolean;
  accessibilityLabel?: string;
};

export function RadioGroup({
  options, value, onChange, size = 2, variant = 'surface', disabled = false, accessibilityLabel,
}: RadioGroupProps) {
  return (
    <Box gap={3} accessibilityLabel={accessibilityLabel}>
      {options.map((opt) => (
        <Box key={opt.value} flexDirection="row" alignItems="center" gap={2}>
          <Radio
            selected={value === opt.value}
            onSelect={() => !disabled && onChange(opt.value)}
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

export default RadioGroup;
