/**
 * HoverCard — floating preview panel. On touch devices there is no hover, so
 * this triggers on long-press (documented mobile adaptation of the desktop
 * hover interaction). Mirrors the Hatch (Radix Themes) model otherwise.
 * Composed of: Box, FloatingPanel (internal).
 * Spec: specs/components/hover-card.md
 */
import React from 'react';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from '../atoms/Box';
import { FloatingPanel, type TriggerProps } from './_FloatingPanel';

type Size = 1 | 2 | 3;

export type HoverCardProps = {
  trigger: React.ReactElement<TriggerProps>;
  children: React.ReactNode;
  visible: boolean;
  onOpenChange: (visible: boolean) => void;
  size?: Size;
};

const RADIUS: Record<Size, 3 | 5> = { 1: 3, 2: 5, 3: 5 };
const PADDING: Record<Size, 3 | 4 | 6> = { 1: 3, 2: 4, 3: 6 };

export function HoverCard({ trigger, children, visible, onOpenChange, size = 2 }: HoverCardProps) {
  const theme = useTheme<Theme>();
  return (
    <FloatingPanel trigger={trigger} triggerGesture="longPress" visible={visible} onOpenChange={onOpenChange}>
      <Box
        backgroundColor="surface"
        borderWidth={1}
        borderColor="border"
        borderRadius={RADIUS[size]}
        padding={PADDING[size]}
        maxWidth={280}
        style={theme.shadows.sm}
      >
        {children}
      </Box>
    </FloatingPanel>
  );
}

export default HoverCard;
