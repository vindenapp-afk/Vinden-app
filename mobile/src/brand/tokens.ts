/**
 * Mobile design tokens: dense and professional, matching the web
 * (frontend/src/design.css). One neutral slate scale, one accent (Vinden blue),
 * hairline borders, small radii.
 */
import { BRAND } from './palette'

export const T = {
  ink: '#0B1220',
  ink2: '#334155',
  ink3: '#64748B',
  ink4: '#94A3B8',
  line: '#E2E8F0',
  lineStrong: '#CBD5E1',
  canvas: '#F3F4F6',
  surface: '#FFFFFF',
  surface2: '#F8FAFC',
  fill: '#F1F5F9',
  accent: BRAND.blue,
  accentSoft: '#EEF4FF',
  accentInk: '#0F4AA8',
  success: '#047857',
  danger: '#B91C1C',
  dangerSoft: '#FEF2F2',
  r1: 4,
  r2: 6,
  r3: 8,
} as const
