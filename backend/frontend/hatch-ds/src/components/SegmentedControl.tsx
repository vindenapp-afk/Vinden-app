/**
 * SegmentedControl — exclusive-choice control, mirrors the Hatch (Radix Themes)
 * model. size 1/2/3 (track heights 24/32/40). Composed of: Box, Text.
 * Selected segment renders as a surface "pill" over a neutral track — the
 * indicator is neutral/dark text, not accent-colored (matches Figma tokens).
 * Spec: specs/components/segmented-control.md
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from '../atoms/Box';
import { Text } from '../atoms/Text';

type Size = 1 | 2 | 3;

export type SegmentedControlOption = { value: string; label: string };

export type SegmentedControlProps = {
  options: SegmentedControlOption[];
  value: string;
  onChange: (value: string) => void;
  size?: Size;
  disabled?: boolean;
  accessibilityLabel?: string;
};

const HEIGHT: Record<Size, number> = { 1: 24, 2: 32, 3: 40 };
const TEXT_VARIANT: Record<Size, 'caption' | 'label' | 'bodyStrong'> = { 1: 'caption', 2: 'label', 3: 'bodyStrong' };

export function SegmentedControl({
  options, value, onChange, size = 2, disabled = false, accessibilityLabel,
}: SegmentedControlProps) {
  const theme = useTheme<Theme>();
  const height = HEIGHT[size];

  return (
    <Box
      flexDirection="row"
      borderRadius={3}
      padding={0.5}
      backgroundColor="surfaceHover"
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={{ opacity: disabled ? theme.opacity.disabled : 1 }}
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => !disabled && onChange(opt.value)}
            disabled={disabled}
            accessibilityRole="tab"
            accessibilityLabel={opt.label}
            accessibilityState={{ selected, disabled }}
            style={{ flex: 1 }}
          >
            <Box
              flex={1}
              minHeight={height}
              alignItems="center"
              justifyContent="center"
              borderRadius={2}
              paddingHorizontal={2}
              style={selected ? { backgroundColor: theme.colors.surface, ...theme.shadows.sm } : undefined}
            >
              <Text variant={TEXT_VARIANT[size]} color={selected ? 'text' : 'textMuted'}>
                {opt.label}
              </Text>
            </Box>
          </Pressable>
        );
      })}
    </Box>
  );
}

export default SegmentedControl;
