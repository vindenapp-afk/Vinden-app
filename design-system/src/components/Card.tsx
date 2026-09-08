/**
 * Card — surface container, mirrors the Hatch (Radix Themes) model.
 * size 1-5 × variant (surface/classic/ghost) × interactive. Composed of: Box.
 * Tokens confirmed from Figma (node 827:6883, re-extracted): padding maps to
 * spacing 3/4/6/7/8 (not a straight 3-7 run), radius to 4/4/5/5/6, and the
 * panel background is a distinct translucent white (`panelDefault`,
 * confirmed #ffffffcc) — not the generic `surface` engine color.
 * Spec: specs/components/card.md
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from '../atoms/Box';

type Size = 1 | 2 | 3 | 4 | 5;
type Variant = 'surface' | 'classic' | 'ghost';

export type CardProps = {
  children: React.ReactNode;
  size?: Size;
  variant?: Variant;
  insetContent?: boolean;
  interactive?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
};

const PADDING: Record<Size, 3 | 4 | 6 | 7 | 8> = { 1: 3, 2: 4, 3: 6, 4: 7, 5: 8 };
const RADIUS: Record<Size, 4 | 5 | 6> = { 1: 4, 2: 4, 3: 5, 4: 5, 5: 6 };

export function Card({
  children, size = 1, variant = 'surface', insetContent = false,
  interactive = false, onPress, accessibilityLabel,
}: CardProps) {
  const theme = useTheme<Theme>();
  const padding = insetContent ? 0 : PADDING[size];
  const radius = RADIUS[size];
  const isGhost = variant === 'ghost';
  const backgroundColor = isGhost ? theme.colors.transparent : theme.colors.panelDefault;

  return (
    <Pressable
      onPress={interactive ? onPress : undefined}
      disabled={!interactive}
      accessibilityRole={interactive ? 'button' : undefined}
      accessibilityLabel={interactive ? accessibilityLabel : undefined}
    >
      {({ pressed }) => (
        <Box
          padding={padding}
          borderRadius={radius}
          borderWidth={isGhost ? 0 : 1}
          borderColor="border"
          style={{
            backgroundColor,
            opacity: interactive && pressed ? theme.opacity.pressed : 1,
            ...(variant === 'classic' ? theme.shadows.sm : null),
          }}
        >
          {children}
        </Box>
      )}
    </Pressable>
  );
}

export default Card;
