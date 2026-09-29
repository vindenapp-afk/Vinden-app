/**
 * Internal shared panel for DropdownMenu / ContextMenu — a floating list of
 * MenuItems. Not part of the public API.
 */
import React from 'react';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from '../atoms/Box';
import { MenuItem, MenuItemProps } from '../atoms/MenuItem';
import { FloatingPanel, type TriggerProps } from './_FloatingPanel';

export type MenuOption = Pick<MenuItemProps, 'label' | 'icon' | 'color' | 'disabled'> & { value: string };

export type MenuPanelProps = {
  trigger: React.ReactElement<TriggerProps>;
  triggerGesture: 'press' | 'longPress';
  options: MenuOption[];
  onSelect: (value: string) => void;
  visible: boolean;
  onOpenChange: (visible: boolean) => void;
  size?: 1 | 2;
};

export function MenuPanel({ trigger, triggerGesture, options, onSelect, visible, onOpenChange, size = 2 }: MenuPanelProps) {
  const theme = useTheme<Theme>();
  return (
    <FloatingPanel trigger={trigger} triggerGesture={triggerGesture} visible={visible} onOpenChange={onOpenChange}>
      <Box
        backgroundColor="surface"
        borderWidth={1}
        borderColor="border"
        borderRadius={4}
        paddingVertical={1}
        minWidth={180}
        style={theme.shadows.md}
      >
        {options.map((opt) => (
          <MenuItem
            key={opt.value}
            label={opt.label}
            icon={opt.icon}
            color={opt.color}
            disabled={opt.disabled}
            size={size}
            onPress={() => { onSelect(opt.value); onOpenChange(false); }}
          />
        ))}
      </Box>
    </FloatingPanel>
  );
}

export default MenuPanel;
