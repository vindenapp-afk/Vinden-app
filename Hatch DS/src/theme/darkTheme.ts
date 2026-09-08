/**
 * Dark theme = the SAME semantic keys as theme.ts, re-pointed at dark primitives.
 * There is no second token set and no `if (dark)` anywhere in components —
 * components read semantic names, this file swaps the values underneath them.
 */
import { createTheme } from '@shopify/restyle';
import { theme, Theme } from './theme';
import { neutral, product, green, red, amber, white, panel } from './tokens';
import { makeControlColors } from './controlColors';

export const darkTheme: Theme = createTheme({
  ...theme,
  controlColors: makeControlColors('dark'),
  colors: {
    ...theme.colors,

    // Dark values now REAL — extracted from Figma's Color Primitives "Dark" mode (20:1)
    // via use_figma. Neutral + semantic scales matched our prior values; Product (accent)
    // and the page-background/text/border semantics are confirmed against Figma.
    bg: neutral.dark[1],             // Tokens/Colors/page-background dark #111113
    bgSubtle: neutral.dark[2],
    surface: neutral.dark[2],        // Panel/solid dark #18191b
    surfaceHover: neutral.dark[3],
    surfaceActive: neutral.dark[4],
    overlay: 'rgba(0,0,0,0.6)',
    panelDefault: panel.dark.default, // #1d1d21b2
    panelSolid: panel.dark.solid,     // #18191b

    border: neutral.dark[5],         // Colors/Border/Default dark #2e3135
    borderStrong: neutral.dark[9],   // Colors/Border/Neutral dark #696e77

    text: white,                     // Tokens/Colors/text dark = pure #ffffff (not neutral-12)
    textMuted: neutral.dark[11],
    textSubtle: neutral.dark[10],
    onAccent: white,

    accent: product.dark[9],
    accentHover: product.dark[10],
    accentSubtle: product.dark[3],
    accentText: product.dark[11],

    danger: red.dark[9],
    dangerText: red.dark[11],
    onDanger: red.dark.contrast,
    warning: amber.dark[9],
    warningText: amber.dark[11],
    onWarning: amber.dark.contrast,
    info: product.dark[9],
    infoText: product.dark[11],
    onInfo: white,
    success: green.dark[9],
    successText: green.dark[11],
  },
});

export default darkTheme;
