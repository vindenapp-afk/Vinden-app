/**
 * RadioCards — mutually-exclusive selection rendered as bordered cards
 * rather than small circle+label rows. Mirrors the Hatch (Radix Themes)
 * model (nodes 1503:64573 container / 1503:64792 item, tokens confirmed).
 * Text sizes line up exactly with our existing ramp: Figma's "2/Medium"
 * (14/20) = our `label`, "3/Medium" (16/24) = our `bodyStrong` — no
 * approximation needed there. Padding/radius-per-size are a documented
 * practical mapping (Figma exposed 4 padding values for 3 sizes).
 * Composed of: Box, Text.
 * Spec: specs/components/radio-cards.md
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from '../atoms/Box';
import { Text } from '../atoms/Text';

type Size = 1 | 2 | 3;
type Variant = 'surface' | 'classic';

export type RadioCardsOption = { value: string; label: string; description?: string };

export type RadioCardsProps = {
  options: RadioCardsOption[];
  value: string;
  onChange: (value: string) => void;
  size?: Size;
  variant?: Variant;
  disabled?: boolean;
};

const PADDING: Record<Size, 3 | 4 | 6> = { 1: 3, 2: 4, 3: 6 };
const RADIUS: Record<Size, 3 | 4> = { 1: 3, 2: 4, 3: 4 };
const TEXT_VARIANT: Record<Size, 'label' | 'bodyStrong'> = { 1: 'label', 2: 'label', 3: 'bodyStrong' };

export function RadioCards({ options, value, onChange, size = 2, variant = 'surface', disabled = false }: RadioCardsProps) {
  const theme = useTheme<Theme>();
  return (
    <Box gap={2}>
      {options.map((opt) => {
        const selected = value === opt.value;
        const accent = theme.controlColors.accent.solid.bg;
        return (
          <Pressable
            key={opt.value}
            onPress={() => !disabled && onChange(opt.value)}
            disabled={disabled}
            accessibilityRole="radio"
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
                  borderRadius="full"
                  borderWidth={1}
                  alignItems="center"
                  justifyContent="center"
                  style={{ borderColor: selected ? accent : theme.colors.border }}
                >
                  {selected ? <Box width={8} height={8} borderRadius="full" style={{ backgroundColor: accent }} /> : null}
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

export default RadioCards;
