/**
 * The variant engine (Tier 3). Encodes the Radix-style
 * `color × variant → { bg, fg, border }` mapping shared by Button, IconButton,
 * Badge, and other controls. Built from primitives per mode so light/dark differ.
 *
 * Values are hex strings applied via `style={{}}` in the control components
 * (not raw literals in those files) — keeping components token-lint clean while
 * supporting the full matrix without exploding the semantic palette.
 */
import { product, neutral, green, red, amber, white } from './tokens';

export type ControlColor = 'accent' | 'neutral' | 'error' | 'success' | 'warning';
export type ControlVariant = 'solid' | 'soft' | 'surface' | 'outline' | 'ghost';
export type VariantStyle = { bg: string; fg: string; border: string };
export type ControlColors = Record<ControlColor, Record<ControlVariant, VariantStyle>>;

type Ramp = { 3: string; 8: string; 9: string; 10: string; 11: string };

export function makeControlColors(mode: 'light' | 'dark'): ControlColors {
  const p = product[mode];
  const n = neutral[mode];
  const r = red[mode];
  const g = green[mode];
  const a = amber[mode];
  const dark = '#1c2024';
  // control "surface" variant bg — Tokens/Colors/surface (light) / Panel translucent (dark), real values.
  const surface = mode === 'light' ? '#ffffffe5' : '#1d1d21b2';
  const T = 'transparent';

  const build = (s: Ramp, solidFg: string): Record<ControlVariant, VariantStyle> => ({
    solid:   { bg: s[9], fg: solidFg, border: s[9] },
    soft:    { bg: s[3], fg: s[11], border: T },
    surface: { bg: surface, fg: s[11], border: n[6] },
    outline: { bg: T, fg: s[11], border: s[8] },
    ghost:   { bg: T, fg: s[11], border: T },
  });

  const cc: ControlColors = {
    accent:  build({ 3: p[3], 8: p[8], 9: p[9], 10: p[10], 11: p[11] }, white),
    neutral: build({ 3: n[3], 8: n[8], 9: n[9], 10: n[10], 11: n[11] }, white),
    error:   build({ 3: r[3], 8: r[8], 9: r[9], 10: r[10], 11: r[11] }, white),
    success: build({ 3: g[3], 8: g[8], 9: g[9], 10: g[10], 11: g[11] }, white),
    warning: build({ 3: a[3], 8: a[8], 9: a[9], 10: a[10], 11: a[11] }, dark),
  };

  // Figma soft accent = Colors/Product/Translucent/3 (rgba(0,71,241,0.07)), NOT the
  // opaque product[3] (#bce1ff). The brand product scale is over-saturated at low
  // steps, so on the white light page a solid soft button looked far bluer than
  // Figma. Dark keeps the opaque step (it sits correctly over the dark page — the
  // approved dark look). Other colors' step-3 already match Figma's pale Radix tints.
  if (mode === 'light') {
    cc.accent.soft = { ...cc.accent.soft, bg: 'rgba(0,71,241,0.07)' };
  }

  return cc;
}
