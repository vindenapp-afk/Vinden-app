/**
 * Badge — small status/count pill, mirrors the Hatch (Radix Themes) model.
 * variant × color × size. Colors from theme.controlColors (variant engine).
 * Spec: specs/atoms/badge.md
 */
import React from 'react';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import type { ControlColor, ControlVariant } from '../theme/controlColors';
import { Box } from './Box';
import { Text } from './Text';

type BadgeVariant = Exclude<ControlVariant, 'ghost'>;
type Size = 1 | 2;

export type BadgeProps = {
  children: string;
  variant?: BadgeVariant;
  color?: ControlColor;
  size?: Size;
};

export function Badge({ children, variant = 'soft', color = 'neutral', size = 1 }: BadgeProps) {
  const theme = useTheme<Theme>();
  const c = theme.controlColors[color][variant];
  return (
    <Box
      flexDirection="row"
      alignItems="center"
      alignSelf="flex-start"
      borderWidth={1}
      borderRadius={1}
      paddingHorizontal={2}
      paddingVertical={size === 2 ? 1 : 0.5}
      style={{ backgroundColor: c.bg, borderColor: c.border }}
    >
      <Text variant="caption" style={{ color: c.fg }}>{children}</Text>
    </Box>
  );
}

export default Badge;
