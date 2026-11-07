/**
 * Box — the layout primitive. All spacing/color/radius props are token-only
 * (Restyle rejects arbitrary values at the type level). Use instead of View.
 * Spec: specs/atoms/box.md
 */
import type * as React from 'react';
import { createBox } from '@shopify/restyle';
import { Theme } from '../theme/theme';

export const Box = createBox<Theme>();
export type BoxProps = React.ComponentProps<typeof Box>;
export default Box;
