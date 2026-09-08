/**
 * Code — inline monospace code chip. Mirrors the Hatch (Radix Themes) model
 * (variant × color via the shared engine). Figma specifies a dedicated code
 * font family, distinct from the Graphik body ramp — a documented deviation,
 * not a raw value: Text's size/lineHeight still come from the `label` variant,
 * only `fontFamily` is overridden.
 * Spec: specs/atoms/code.md
 */
import React from 'react';
import { Platform } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import type { ControlVariant } from '../theme/controlColors';
import { Box } from './Box';
import { Text } from './Text';

/**
 * System monospace, per platform. 'Menlo' ships with iOS/macOS but does NOT
 * exist on Android — naming it there silently falls back to the proportional
 * default (Roboto), so code chips rendered as body text on every Android
 * device. Android's built-in family is the generic 'monospace' (Droid Sans
 * Mono). Using system families keeps this asset-free: nothing to bundle, and
 * no dependency on the host app having loaded a font.
 */
const MONO_FAMILY = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace', // web + anything else
});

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
      <Text variant="label" style={{ color: c.fg, fontFamily: MONO_FAMILY }}>{children}</Text>
    </Box>
  );
}

export default Code;
