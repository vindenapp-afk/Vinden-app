/**
 * AspectRatio — layout utility enforcing a fixed width/height ratio on its
 * child (e.g. media). Mirrors the Hatch (Radix Themes) model. Pure layout —
 * no semantic tokens involved.
 * Spec: specs/atoms/aspect-ratio.md
 */
import React from 'react';
import { Box } from './Box';

export type AspectRatioProps = {
  /** width / height, e.g. 16/9, 1, 2/3. */
  ratio?: number;
  children: React.ReactNode;
};

export function AspectRatio({ ratio = 16 / 9, children }: AspectRatioProps) {
  return (
    <Box width="100%" aspectRatio={ratio} overflow="hidden">
      {children}
    </Box>
  );
}

export default AspectRatio;
