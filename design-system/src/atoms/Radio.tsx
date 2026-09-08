/**
 * Radio — single circular selection control, mirrors the Hatch (Radix Themes)
 * model. size × variant × selected. Pure control — a parent (e.g. a future
 * RadioGroup) manages exclusivity across a set.
 * Spec: specs/atoms/radio.md
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from './Box';

type Size = 1 | 2 | 3;
type Variant = 'surface' | 'soft';

export type RadioProps = {
  selected?: boolean;
  onSelect?: () => void;
  size?: Size;
  variant?: Variant;
  disabled?: boolean;
  accessibilityLabel: string;
};

const BOX: Record<Size, number> = { 1: 14, 2: 16, 3: 20 };

export function Radio({
  selected = false, onSelect, size = 2, variant = 'surface', disabled = false, accessibilityLabel,
}: RadioProps) {
  const theme = useTheme<Theme>();
  const box = BOX[size];
  const accentSolid = theme.controlColors.accent.solid;
  const outerBg = selected && variant === 'soft' ? theme.controlColors.accent.soft.bg : theme.colors.surface;
  const outerBorder = selected ? accentSolid.bg : theme.colors.border;

  return (
    <Pressable
      onPress={onSelect}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: selected, disabled }}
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
            borderRadius="full"
            alignItems="center"
            justifyContent="center"
            style={{ backgroundColor: outerBg, borderColor: outerBorder }}
          >
            {selected ? (
              <Box
                width={box * 0.5}
                height={box * 0.5}
                borderRadius="full"
                style={{ backgroundColor: accentSolid.bg }}
              />
            ) : null}
          </Box>
        </Box>
      )}
    </Pressable>
  );
}

export default Radio;
