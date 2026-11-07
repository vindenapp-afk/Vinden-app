/**
 * Icon — typed registry of glyphs. `name` is a union, so an unknown icon is a
 * compile error. Sizes and colors are tokens.
 *
 * IMPORTANT: geometry is hand-authored placeholder (simple 24x24 stroke
 * shapes), NOT exported from Figma. Real SVG export was attempted and
 * blocked: the icon library lives in a separate Figma team library, and
 * resolving its components to real node IDs requires either a Code
 * Connect–capable seat (Org/Enterprise plan) or a Figma personal access
 * token hitting the REST API directly — neither is available through this
 * MCP connection. Each entry below is annotated with the REAL confirmed
 * Figma layer name (found via search_design_system) so swapping in the
 * real export later is a name-for-name lookup, not a re-discovery.
 * Spec: specs/atoms/icon.md
 */
import React from 'react';
import { Svg, Path } from 'react-native-svg';
import { useTheme } from '@shopify/restyle';
import { Theme } from '../theme/theme';

/**
 * Registry — 24x24 viewBox path data, placeholder geometry.
 * Figma name in the trailing comment where confirmed (search_design_system).
 */
export const ICONS = {
  heart: 'M12 21s-7.5-4.9-10-9.2C.4 8.8 2 5 5.5 5 7.6 5 9 6.3 12 9c3-2.7 4.4-4 6.5-4C22 5 23.6 8.8 22 11.8 19.5 16.1 12 21 12 21z', // Objects / heart-filled
  comment: 'M4 4h16v12H7l-3 3V4z', // Comment
  share: 'M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z', // airplane - Solid
  more: 'M6 12h.01M12 12h.01M18 12h.01', // Abstract / dots-vertical
  plus: 'M12 5v14M5 12h14', // Abstract / plus
  check: 'M5 13l4 4L19 7', // Abstract / check
  minus: 'M5 12h14', // minus-circle - Outline
  close: 'M6 6l12 12M18 6L6 18', // cross - Duotone
  chevronDown: 'M6 9l6 6 6-6', // Arrows / chevron-down
  chevronUp: 'M6 15l6-6 6 6', // Arrows / chevron-up
  chevronLeft: 'M15 18l-6-6 6-6', // Arrows / chevron-left
  chevronRight: 'M9 18l6-6-6-6', // Arrows / chevron-right
  search: 'M11 3a8 8 0 100 16 8 8 0 000-16zM21 21l-4.35-4.35', // magnifier - Outline
  bell: 'M12 2a6 6 0 00-6 6c0 7-3 9-3 9h18s-3-2-3-9a6 6 0 00-6-6zM10 21a2 2 0 004 0', // notification - Outline
  bookmark: 'M6 3h12a1 1 0 011 1v17l-7-4-7 4V4a1 1 0 011-1z', // bookmark - Outline
  calendar: 'M4 5h16a1 1 0 011 1v14a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1zM3 10h18M8 3v4M16 3v4', // calendar-2 - Outline
  camera: 'M4 8h3l2-3h6l2 3h3a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1zM12 17a4 4 0 100-8 4 4 0 000 8z', // Objects / camera
  edit: 'M4 20h4L18 10l-4-4L4 16v4zM14 4l4 4', // pencil
  trash: 'M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14', // trash - Solid
  settings: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1', // setting-2 - Solid
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0', // profile-circle - Outline
  home: 'M3 11l9-8 9 8M5 10v10h14V10', // Objects / home
  mail: 'M3 5h18v14H3V5zM3 5l9 7 9-7', // Objects / envelope-open
  lock: 'M6 11V7a6 6 0 1112 0v4M5 11h14v10H5V11z', // lock - Duotone
  eye: 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7zM12 15a3 3 0 100-6 3 3 0 000 6z', // Objects / eye-open
  eyeOff: 'M3 3l18 18M10.6 10.6a3 3 0 004.24 4.24M9.9 5.1A11 11 0 0122 12s-1.5 2.7-4.2 4.6M6.1 6.1C3.9 7.6 2 12 2 12s2.5 4.5 7 6.4', // Objects / eye-none
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16', // exit-up - Outline
  download: 'M12 4v12M7 11l5 5 5-5M4 20h16', // exit-down - Outline
  image: 'M4 4h16v16H4V4zM4 16l5-5 4 4 3-3 4 4M9 9a1 1 0 100-2 1 1 0 000 2z', // picture - Duotone
  mic: 'M12 2a3 3 0 00-3 3v6a3 3 0 006 0V5a3 3 0 00-3-3zM5 10a7 7 0 0014 0M12 19v3', // Voice
  location: 'M12 21s-7-6.5-7-11a7 7 0 0114 0c0 4.5-7 11-7 11zM12 12a2 2 0 100-4 2 2 0 000 4z', // geolocation - Outline
  tag: 'M20.59 13.41L11 3.83A2 2 0 009.58 3.2L3 3v6.58a2 2 0 00.63 1.41l9.58 9.58a2 2 0 002.83 0l4.55-4.55a2 2 0 000-2.83zM7 7h.01', // price-tag - Duotone
  menu: 'M3 6h18M3 12h18M3 18h18', // Abstract / hamburger-menu
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z', // send arrow (reuses share geometry)
  arrowLeft: 'M19 12H5M12 19l-7-7 7-7', // no confirmed Figma match — kept for common UI needs
  arrowRight: 'M5 12h14M12 5l7 7-7 7', // no confirmed Figma match — kept for common UI needs
  link: 'M9 17H7a5 5 0 010-10h2M15 7h2a5 5 0 010 10h-2M8 12h8', // no confirmed Figma match — kept for common UI needs
  filter: 'M3 4h18l-7 8v6l-4 2v-8z', // no confirmed Figma match — kept for common UI needs
  video: 'M17 10.5V7a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h12a1 1 0 001-1v-3.5l4 3.5v-11z', // no confirmed Figma match — kept for common UI needs
} as const;

export type IconName = keyof typeof ICONS;
type Size = 'sm' | 'md' | 'lg';
const PX: Record<Size, number> = { sm: 16, md: 20, lg: 24 };

export type IconProps = {
  name: IconName;
  size?: Size;
  color?: keyof Theme['colors'];
  /** Raw color override (used by controls that resolve colors from the variant engine). */
  tint?: string;
  /** Provide when the icon conveys meaning on its own (e.g. an icon-only button). */
  accessibilityLabel?: string;
};

export function Icon({ name, size = 'md', color = 'text', tint, accessibilityLabel }: IconProps) {
  const theme = useTheme<Theme>();
  const px = PX[size];
  const stroke = tint ?? theme.colors[color];
  return (
    <Svg
      width={px}
      height={px}
      style={{ flexShrink: 0 }}
      viewBox="0 0 24 24"
      fill="none"
      stroke={stroke}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityRole={accessibilityLabel ? 'image' : 'none'}
      accessibilityLabel={accessibilityLabel}
    >
      <Path
        d={ICONS[name]}
        fill="none"
        stroke={stroke}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export default Icon;
