/**
 * ContextMenu — a menu of actions triggered by long-pressing the trigger
 * (the mobile adaptation of desktop right-click). Mirrors the Hatch (Radix
 * Themes) model. Composed of: MenuPanel (internal), MenuItem.
 * Spec: specs/components/context-menu.md
 */
import React from 'react';
import { MenuPanel, MenuOption } from './_MenuPanel';
import type { TriggerProps } from './_FloatingPanel';

export type { MenuOption };

export type ContextMenuProps = {
  trigger: React.ReactElement<TriggerProps>;
  options: MenuOption[];
  onSelect: (value: string) => void;
  visible: boolean;
  onOpenChange: (visible: boolean) => void;
  size?: 1 | 2;
};

export function ContextMenu(props: ContextMenuProps) {
  return <MenuPanel {...props} triggerGesture="longPress" />;
}

export default ContextMenu;
