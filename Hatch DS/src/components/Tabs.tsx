/**
 * Tabs — horizontal tab bar with an underline indicator. Mirrors the Hatch
 * (Radix Themes) model. size 1/2 (heights 32/40). Active tab text is
 * accent-colored (confirmed: Product/Solid/10,12), not just darkened —
 * distinct from SegmentedControl's neutral-pill indicator.
 * Composed of: Box, Text.
 * Spec: specs/components/tabs.md
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from '../atoms/Box';
import { Text } from '../atoms/Text';

type Size = 1 | 2;

export type TabsOption = { value: string; label: string };

export type TabsProps = {
  options: TabsOption[];
  value: string;
  onChange: (value: string) => void;
  size?: Size;
  disabled?: boolean;
};

const HEIGHT: Record<Size, number> = { 1: 32, 2: 40 };
const TEXT_VARIANT: Record<Size, 'caption' | 'label'> = { 1: 'caption', 2: 'label' };

export function Tabs({ options, value, onChange, size = 2, disabled = false }: TabsProps) {
  const theme = useTheme<Theme>();
  return (
    <Box flexDirection="row" borderBottomWidth={1} borderColor="border" accessibilityRole="tablist">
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
          >
            <Box
              minHeight={HEIGHT[size]}
              paddingHorizontal={3}
              alignItems="center"
              justifyContent="center"
              borderBottomWidth={2}
              style={{
                borderColor: selected ? theme.colors.accent : 'transparent',
                opacity: disabled ? theme.opacity.disabled : 1,
              }}
            >
              <Text variant={TEXT_VARIANT[size]} color={selected ? 'accentText' : 'textMuted'}>
                {opt.label}
              </Text>
            </Box>
          </Pressable>
        );
      })}
    </Box>
  );
}

export default Tabs;
