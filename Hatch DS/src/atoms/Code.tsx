/**
 * Code — inline monospace code chip. Mirrors the Hatch (Radix Themes) model
 * (variant × color via the shared engine). Font is Menlo (Figma: a dedicated
 * code font family, distinct from the Graphik body ramp — documented
 * deviation, not a raw value: Text's size/lineHeight still come from the
 * `label` variant, only `fontFamily` is overridden).
 * Spec: specs/atoms/code.md
 */
import React from 'react';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import type { ControlVariant } from '../theme/controlColors';
import { Box } from './Box';
import { Text } from './Text';

type Variant = Extract<ControlVariant, 'solid' | 'soft' | 'outline' | 'ghost'>;

export type CodeProps = {
  children: string;
  variant?: Variant;
};

export function Code({ children, variant = 'soft' }: CodeProps) {
  const theme = useTheme<Theme>();
  const c = theme.controlColors.accent[variant];
  return (
    <Box
      alignSelf="flex-start"
      borderWidth={1}
      borderRadius={1}
      paddingHorizontal={1}
      style={{ backgroundColor: c.bg, borderColor: c.border }}
    >
      <Text variant="label" style={{ color: c.fg, fontFamily: 'Menlo' }}>{children}</Text>
    </Box>
  );
}

export default Code;
