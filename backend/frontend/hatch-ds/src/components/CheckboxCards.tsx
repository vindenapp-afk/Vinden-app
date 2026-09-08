/**
 * CheckboxCards — independently-toggleable multi-select rendered as bordered
 * cards. Mirrors the Hatch (Radix Themes) model (nodes 1501:59323 container /
 * 1501:37739 item, tokens confirmed) — same anatomy as RadioCards with a
 * square check indicator and multi-select value.
 * Composed of: Box, Text, Icon.
 * Spec: specs/components/checkbox-cards.md
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from '../atoms/Box';
import { Text } from '../atoms/Text';
import { Icon } from '../atoms/Icon';

type Size = 1 | 2 | 3;
type Variant = 'surface' | 'classic';

export type CheckboxCardsOption = { value: string; label: string; description?: string };

export type CheckboxCardsProps = {
  options: CheckboxCardsOption[];
  value: string[];
  onChange: (value: string[]) => void;
  size?: Size;
  variant?: Variant;
  disabled?: boolean;
};

const PADDING: Record<Size, 3 | 4 | 6> = { 1: 3, 2: 4, 3: 6 };
const RADIUS: Record<Size, 3 | 4> = { 1: 3, 2: 4, 3: 4 };
const TEXT_VARIANT: Record<Size, 'label' | 'bodyStrong'> = { 1: 'label', 2: 'label', 3: 'bodyStrong' };

export function CheckboxCards({ options, value, onChange, size = 2, variant = 'surface', disabled = false }: CheckboxCardsProps) {
  const theme = useTheme<Theme>();
  const toggle = (v: string) => {
    if (disabled) return;
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  };

  return (
    <Box gap={2}>
      {options.map((opt) => {
        const selected = value.includes(opt.value);
        const accent = theme.controlColors.accent.solid.bg;
        return (
          <Pressable
            key={opt.value}
            onPress={() => toggle(opt.value)}
            disabled={disabled}
            accessibilityRole="checkbox"
            accessibilityLabel={opt.label}
            accessibilityState={{ checked: selected, disabled }}
          >
            {({ pressed }) => (
              <Box
                flexDirection="row"
                alignItems="center"
                gap={3}
                padding={PADDING[size]}
                borderWidth={1}
                borderRadius={RADIUS[size]}
                style={{
                  backgroundColor: theme.colors.surface,
                  borderColor: selected ? accent : theme.colors.border,
                  opacity: disabled ? theme.opacity.disabled : pressed ? theme.opacity.pressed : 1,
                  ...(variant === 'classic' || selected ? theme.shadows.sm : null),
                }}
              >
                <Box
                  width={16}
                  height={16}
                  borderRadius={1}
                  borderWidth={1}
                  alignItems="center"
                  justifyContent="center"
                  style={{ backgroundColor: selected ? accent : theme.colors.surface, borderColor: selected ? accent : theme.colors.border }}
                >
                  {selected ? <Icon name="check" size="sm" tint={theme.colors.onAccent} /> : null}
                </Box>
                <Box flex={1}>
                  <Text variant={TEXT_VARIANT[size]}>{opt.label}</Text>
                  {opt.description ? <Text variant="caption" color="textMuted">{opt.description}</Text> : null}
                </Box>
              </Box>
            )}
          </Pressable>
        );
      })}
    </Box>
  );
}

export default CheckboxCards;
