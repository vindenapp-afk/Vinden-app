/**
 * Text — all typography. `variant` selects a role from the type ramp; `color`
 * is a semantic token. Respects OS Dynamic Type by default.
 * Spec: specs/atoms/text.md
 */
import type * as React from 'react';
import { createText } from '@shopify/restyle';
import { Theme } from '../theme/theme';

export const Text = createText<Theme>();
export type TextProps = React.ComponentProps<typeof Text>;
export default Text;
