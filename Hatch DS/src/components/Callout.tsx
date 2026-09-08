/**
 * Callout — icon + text banner, mirrors the Hatch (Radix Themes) model.
 * size 1/2/3 × variant (soft/surface/outline) × color. Composed of: Box, Icon, Text.
 * Spec: specs/components/callout.md
 */
import React from 'react';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import type { ControlColor, ControlVariant } from '../theme/controlColors';
import { Box } from '../atoms/Box';
import { Text } from '../atoms/Text';
import { Icon, IconName } from '../atoms/Icon';

type Size = 1 | 2 | 3;
type Variant = Extract<ControlVariant, 'soft' | 'surface' | 'outline'>;

export type CalloutProps = {
  children: string;
  icon?: IconName;
  size?: Size;
  variant?: Variant;
  color?: ControlColor;
};

const PADDING: Record<Size, 1 | 2 | 3 | 4> = { 1: 2, 2: 3, 3: 4 };
const RADIUS: Record<Size, 3 | 4 | 5> = { 1: 3, 2: 4, 3: 5 };
const TEXT_VARIANT: Record<Size, 'caption' | 'body' | 'bodyStrong'> = { 1: 'caption', 2: 'body', 3: 'bodyStrong' };

export function Callout({ children, icon, size = 2, variant = 'soft', color = 'accent' }: CalloutProps) {
  const theme = useTheme<Theme>();
  const c = theme.controlColors[color][variant];

  return (
    <Box
      flexDirection="row"
      alignItems="flex-start"
      gap={2}
      padding={PADDING[size]}
      borderWidth={1}
      borderRadius={RADIUS[size]}
      style={{ backgroundColor: c.bg, borderColor: c.border }}
    >
      {icon ? <Icon name={icon} size="md" tint={c.fg} /> : null}
      <Text variant={TEXT_VARIANT[size]} style={{ color: c.fg, flex: 1 }}>{children}</Text>
    </Box>
  );
}

export default Callout;
