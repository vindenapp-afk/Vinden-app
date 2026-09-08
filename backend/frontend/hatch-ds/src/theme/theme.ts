/**
 * TIER 2 (semantic) + TIER 3 (component variants) — the light theme.
 * This is the developer-facing vocabulary. Components consume ONLY these names.
 * Dark mode (darkTheme.ts) re-maps the same semantic keys to dark primitives.
 */
import { createTheme } from '@shopify/restyle';
import {
  neutral, product, green, red, amber, white, panel,
  spacing, radii, textVariantsRamp, elevation, sizing, opacity, motion,
} from './tokens';
import { makeControlColors } from './controlColors';

/** Keeps the color KEYS as a literal union (for `color="surface"` typing) while
 *  widening VALUES to string, so darkTheme can assign different hexes. */
const widen = <T extends Record<string, string>>(o: T): { [K in keyof T]: string } => o;

const palette = widen({
  // Backgrounds — Hatch light mode: white page + white surfaces, separated by borders
  bg: white,                       // Tokens/Colors/page-background #ffffff
  bgSubtle: neutral.light[1],      // #fcfcfd
  surface: white,                  // Surface/Primary #ffffff
  surfaceHover: neutral.light[3],
  surfaceActive: neutral.light[4],
  overlay: 'rgba(0,0,0,0.5)',
  panelDefault: panel.light.default, // Card panel — translucent (confirmed #ffffffcc)
  panelSolid: panel.light.solid,     // Dialog panel — opaque

  // Borders
  border: neutral.light[5],        // Colors/Border/Default #e0e1e6
  borderStrong: neutral.light[9],  // Colors/Border/Neutral #8b8d98

  // Content
  text: neutral.light[12],         // #1c2024
  textMuted: neutral.light[11],    // #60646c
  textSubtle: neutral.light[10],   // #80838d
  onAccent: white,                 // Tokens/Colors/Content #ffffff

  // Accent (brand) — Product blue #2977ff
  accent: product.light[9],
  accentHover: product.light[10],
  // Colors/Product/Translucent/3. Figma uses the TRANSLUCENT product scale for soft/
  // subtle accent surfaces; the opaque product.light[3] (#bce1ff) reads far too
  // saturated over the white page (this brand scale is over-saturated at low steps).
  accentSubtle: 'rgba(0,71,241,0.07)',
  accentText: product.light[11],

  // Status
  danger: red.light[9],
  dangerText: red.light[11],
  onDanger: red.light.contrast,
  warning: amber.light[9],
  warningText: amber.light[11],
  onWarning: amber.light.contrast,
  info: product.light[9],
  infoText: product.light[11],
  onInfo: white,
  success: green.light[9],
  successText: green.light[11],

  transparent: 'transparent',
});

export const theme = createTheme({
  colors: palette,
  spacing,
  borderRadii: radii,
  // borderWidths intentionally omitted so `borderWidth={1}` accepts a raw hairline value.
  opacity,
  sizing,
  breakpoints: { phone: 0, tablet: 768 },
  shadows: elevation,
  motion,

  textVariants: {
    defaults: { ...textVariantsRamp.body, color: 'text' },
    display: { ...textVariantsRamp.display, color: 'text' },
    heading: { ...textVariantsRamp.heading, color: 'text' },
    title: { ...textVariantsRamp.title, color: 'text' },
    subtitle: { ...textVariantsRamp.subtitle, color: 'text' },
    body: { ...textVariantsRamp.body, color: 'text' },
    bodyStrong: { ...textVariantsRamp.bodyStrong, color: 'text' },
    label: { ...textVariantsRamp.label, color: 'text' },
    caption: { ...textVariantsRamp.caption, color: 'textMuted' },
  },

  // TIER 3 — the variant engine (color × variant → bg/fg/border), shared by controls.
  controlColors: makeControlColors('light'),
});

export type Theme = typeof theme;
export default theme;
