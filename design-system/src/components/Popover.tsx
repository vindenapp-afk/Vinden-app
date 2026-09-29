/**
 * Popover — floating panel of arbitrary content, triggered by pressing the
 * trigger. Mirrors the Hatch (Radix Themes) model. Composed of: Box,
 * FloatingPanel (internal).
 * Spec: specs/components/popover.md
 */
import React from 'react';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from '../atoms/Box';
import { FloatingPanel, type TriggerProps } from './_FloatingPanel';

type Size = 1 | 2 | 3 | 4;

export type PopoverProps = {
  trigger: React.ReactElement<TriggerProps>;
  children: React.ReactNode;
  visible: boolean;
  onOpenChange: (visible: boolean) => void;
  size?: Size;
  insetContent?: boolean;
};

const RADIUS: Record<Size, 3 | 4 | 5 | 6> = { 1: 3, 2: 4, 3: 5, 4: 6 };
const PADDING: Record<Size, 3 | 4 | 6 | 7> = { 1: 3, 2: 4, 3: 6, 4: 7 };

export function Popover({ trigger, children, visible, onOpenChange, size = 2, insetContent = false }: PopoverProps) {
  const theme = useTheme<Theme>();
  return (
    <FloatingPanel trigger={trigger} triggerGesture="press" visible={visible} onOpenChange={onOpenChange}>
      <Box
        backgroundColor="surface"
        borderWidth={1}
        borderColor="border"
        borderRadius={RADIUS[size]}
        padding={insetContent ? 0 : PADDING[size]}
        maxWidth={320}
        style={theme.shadows.md}
      >
        {children}
      </Box>
    </FloatingPanel>
  );
}

export default Popover;
