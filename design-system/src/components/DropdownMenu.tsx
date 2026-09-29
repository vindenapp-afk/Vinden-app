/**
 * DropdownMenu — a menu of actions triggered by pressing a button.
 * Mirrors the Hatch (Radix Themes) model. Composed of: MenuPanel (internal),
 * MenuItem.
 * Spec: specs/components/dropdown-menu.md
 */
import React from 'react';
import { MenuPanel, MenuOption } from './_MenuPanel';
import type { TriggerProps } from './_FloatingPanel';

export type { MenuOption };

export type DropdownMenuProps = {
  trigger: React.ReactElement<TriggerProps>;
  options: MenuOption[];
  onSelect: (value: string) => void;
  visible: boolean;
  onOpenChange: (visible: boolean) => void;
  size?: 1 | 2;
};

export function DropdownMenu(props: DropdownMenuProps) {
  return <MenuPanel {...props} triggerGesture="press" />;
}

export default DropdownMenu;
