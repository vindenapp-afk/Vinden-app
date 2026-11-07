/**
 * MenuItem — a single row within a Dropdown/Context menu panel.
 * Mirrors the Hatch (Radix Themes) menu-item model: size 1/2 (height 24/32).
 * Spec: specs/atoms/menu-item.md
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from './Box';
import { Text } from './Text';
import { Icon, IconName } from './Icon';

type Size = 1 | 2;

export type MenuItemProps = {
  label: string;
  icon?: IconName;
  onPress: () => void;
  color?: 'default' | 'error';
  disabled?: boolean;
  size?: Size;
};

const HEIGHT: Record<Size, number> = { 1: 24, 2: 32 };
const TEXT_VARIANT: Record<Size, 'caption' | 'label'> = { 1: 'caption', 2: 'label' };

export function MenuItem({ label, icon, onPress, color = 'default', disabled = false, size = 2 }: MenuItemProps) {
  const theme = useTheme<Theme>();
  const textColor = color === 'error' ? 'dangerText' : 'text';

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="menuitem"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      {({ pressed }) => (
        <Box
          flexDirection="row"
          alignItems="center"
          gap={2}
          minHeight={HEIGHT[size]}
          paddingHorizontal={3}
          borderRadius={2}
          style={{
            backgroundColor: pressed ? theme.colors.surfaceHover : 'transparent',
            opacity: disabled ? theme.opacity.disabled : 1,
          }}
        >
          {icon ? <Icon name={icon} size="sm" color={color === 'error' ? 'dangerText' : 'textMuted'} /> : null}
          <Text variant={TEXT_VARIANT[size]} color={textColor}>{label}</Text>
        </Box>
      )}
    </Pressable>
  );
}

export default MenuItem;
