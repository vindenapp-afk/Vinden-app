/**
 * Blockquote — an indented, accent-bordered quote. Mirrors the Hatch (Radix
 * Themes) model. Practical subset: exposes our existing Text `variant` names
 * (body/title/heading…) rather than Figma's parallel numeric 1-9 type scale,
 * to avoid a second, inconsistent sizing system.
 * Spec: specs/atoms/blockquote.md
 */
import React from 'react';
import { Box } from './Box';
import { Text, TextProps } from './Text';

export type BlockquoteProps = {
  children: string;
  variant?: TextProps['variant'];
};

export function Blockquote({ children, variant = 'body' }: BlockquoteProps) {
  return (
    <Box flexDirection="row" gap={3}>
      <Box width={3} borderRadius="full" backgroundColor="accent" />
      <Text variant={variant} color="textMuted" style={{ flex: 1 }}>{children}</Text>
    </Box>
  );
}

export default Blockquote;
