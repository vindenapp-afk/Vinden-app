/**
 * Tag — filter/selection chip, mirrors the Hatch (Radix Themes) model.
 * Uses named sizes (Small/Medium/Large) per Figma, not the numeric 1-4 scale
 * used elsewhere. Optionally pressable (toggle-select filter pattern).
 * Spec: specs/atoms/tag.md
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from './Box';
import { Text } from './Text';

type Size = 'sm' | 'md' | 'lg';

export type TagProps = {
  children: string;
  size?: Size;
  selected?: boolean;
  onPress?: () => void;
};

const HEIGHT: Record<Size, number> = { sm: 20, md: 28, lg: 34 };
const PADDING_X: Record<Size, 1 | 2 | 3> = { sm: 1, md: 2, lg: 3 };
const TEXT_VARIANT: Record<Size, 'caption' | 'label' | 'bodyStrong'> = { sm: 'caption', md: 'label', lg: 'bodyStrong' };

export function Tag({ children, size = 'md', selected = false, onPress }: TagProps) {
  const theme = useTheme<Theme>();
  const c = selected ? theme.controlColors.accent.soft : theme.controlColors.neutral.outline;

  const chip = (pressed?: boolean) => (
    <Box
      flexDirection="row"
      alignItems="center"
      justifyContent="center"
      minHeight={HEIGHT[size]}
      paddingHorizontal={PADDING_X[size]}
      borderWidth={1}
      borderRadius="full"
      style={{
        backgroundColor: c.bg,
        borderColor: c.border,
        opacity: pressed ? theme.opacity.pressed : 1,
      }}
    >
      <Text variant={TEXT_VARIANT[size]} style={{ color: c.fg }}>{children}</Text>
    </Box>
  );

  if (!onPress) return chip();

  return (
    <Pressable
      onPress={onPress}
      // Vertical padding up to a 44 px touch area; the visual size is unchanged.
      hitSlop={{ top: Math.ceil((44 - HEIGHT[size]) / 2), bottom: Math.ceil((44 - HEIGHT[size]) / 2), left: 4, right: 4 }}
      accessibilityRole="button"
      accessibilityLabel={children}
      accessibilityState={{ selected }}
    >
      {({ pressed }) => chip(pressed)}
    </Pressable>
  );
}

export default Tag;
