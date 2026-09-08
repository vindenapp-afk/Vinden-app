/**
 * Dialog — centered modal panel. Mirrors the Hatch (Radix Themes) model.
 * size 1/2/3/4 (widths 332/432/432/482, clamped to 92% of screen width).
 * Tokens confirmed from Figma (re-extracted): panel bg is opaque `panelSolid`
 * (#ffffff, distinct from Card's translucent `panelDefault`), radius 5 (12),
 * padding 6 (24), shadow-6 (largest elevation tier — approximated by `lg`).
 * Composed of: Box.
 * Spec: specs/components/dialog.md
 */
import React from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';
import { Box } from '../atoms/Box';

type Size = 1 | 2 | 3 | 4;

export type DialogProps = {
  visible: boolean;
  onRequestClose: () => void;
  size?: Size;
  insetContent?: boolean;
  children: React.ReactNode;
  accessibilityLabel?: string;
};

const WIDTH: Record<Size, number> = { 1: 332, 2: 432, 3: 432, 4: 482 };

export function Dialog({ visible, onRequestClose, size = 3, insetContent = false, children, accessibilityLabel }: DialogProps) {
  const theme = useTheme<Theme>();
  const { width: screenWidth } = useWindowDimensions();

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onRequestClose}>
      <Box flex={1} alignItems="center" justifyContent="center" style={{ backgroundColor: theme.colors.overlay }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onRequestClose} />
        <Pressable onPress={() => {}}>
          <Box
            width={Math.min(WIDTH[size], screenWidth * 0.92)}
            backgroundColor="panelSolid"
            borderRadius={5}
            padding={insetContent ? 0 : 6}
            style={theme.shadows.lg}
            accessibilityViewIsModal
            accessibilityLabel={accessibilityLabel}
          >
            {children}
          </Box>
        </Pressable>
      </Box>
    </Modal>
  );
}

export default Dialog;
