/**
 * TIER 1 — PRIMITIVES (reference tokens).
 * Hand-maintained source of truth. It was generated from the former
 * design-system/tokens/tokens.json (see git history); that generator is gone.
 * Run `npm run check:contrast -w apps/mobile` after changing a colour.
 * App code MUST NOT import these directly — they feed the semantic layer only.
 */

export const neutral = { light: {
  1: '#fcfcfd',
  2: '#f9f9fb',
  3: '#f0f0f3',
  4: '#e8e8ec',
  5: '#e0e1e6',
  6: '#d9d9e0',
  7: '#cdced6',
  8: '#b9bbc6',
  9: '#8b8d98',
  10: '#80838d',
  11: '#60646c',
  12: '#1c2024'
}, dark: {
  1: '#111113',
  2: '#18191b',
  3: '#212225',
  4: '#272a2d',
  5: '#2e3135',
  6: '#363a3f',
  7: '#43484e',
  8: '#5a6169',
  9: '#696e77',
  10: '#777b84',
  11: '#b0b4ba',
  12: '#edeef0'
} } as const;
export const product = { light: {
  1: '#f2f2f6',
  2: '#e3f3ff',
  3: '#bce1ff',
  4: '#8fceff',
  5: '#5cbbff',
  6: '#31aaff',
  7: '#019aff',
  8: '#1f8bff',
  9: '#2977ff',
  10: '#2e65ec',
  11: '#3342cc',
  12: '#1f2d5c'
}, dark: {
  1: '#f2f2f6',
  2: '#3342cc',
  3: '#2e65ec',
  4: '#2977ff',
  5: '#1f8bff',
  6: '#019aff',
  7: '#31aaff',
  8: '#2977ff',
  9: '#1f8bff',
  10: '#019aff',
  11: '#31aaff',
  12: '#d6e1ff'
} } as const;
export const green = { light: {
  3: '#e6f6eb',
  8: '#5bb98b',
  9: '#30a46c',
  10: '#2b9a66',
  11: '#218358'
}, dark: {
  3: '#132d21',
  8: '#2f7c57',
  9: '#30a46c',
  10: '#33b074',
  11: '#3dd68c'
} } as const;
export const red = { light: {
  3: '#feebec',
  8: '#eb8e90',
  9: '#e5484d',
  10: '#dc3e42',
  11: '#ce2c31',
  'contrast': '#ffffff'
}, dark: {
  3: '#3b1219',
  8: '#b54548',
  9: '#e5484d',
  10: '#ec5d5e',
  11: '#ff9592',
  'contrast': '#ffffff'
} } as const;
export const amber = { light: {
  3: '#fff7c2',
  8: '#e2a336',
  9: '#ffc53d',
  10: '#ffba18',
  11: '#ab6400',
  'contrast': '#1c2024'
}, dark: {
  3: '#302008',
  8: '#8f6424',
  9: '#ffc53d',
  10: '#ffd60a',
  11: '#ffca16',
  'contrast': '#1c2024'
} } as const;
export const white = '#ffffff';
export const black = '#000000';
export const panel = { light: {
  'default': '#ffffffcc',
  'solid': '#ffffff'
}, dark: {
  'default': '#1d1d21b2',
  'solid': '#18191b'
} } as const;

export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  7: 32,
  8: 40,
  9: 48,
  10: 64,
  0.5: 2,
  1.5: 6
} as const;
export const radii = {
  0: 0,
  1: 3,
  2: 4,
  3: 6,
  4: 8,
  5: 12,
  6: 16,
  'full': 9999,
  'round': 999
} as const;
export const borderWidths = {
  'hairline': 1,
  'thin': 1,
  'thick': 2
} as const;
export const opacity = {
  'disabled': 0.4,
  'pressed': 0.92,
  'muted': 0.64,
  'scrim': 0.5
} as const;

export const textVariantsRamp = {
  'display': {
    'fontSize': 35,
    'lineHeight': 40,
    'fontWeight': '500',
    'letterSpacing': -0.16,
    'fontFamily': 'Graphik-Medium'
  },
  'heading': {
    'fontSize': 24,
    'lineHeight': 30,
    'fontWeight': '500',
    'letterSpacing': -0.1,
    'fontFamily': 'Graphik-Medium'
  },
  'title': {
    'fontSize': 20,
    'lineHeight': 28,
    'fontWeight': '500',
    'letterSpacing': -0.08,
    'fontFamily': 'Graphik-Medium'
  },
  'body': {
    'fontSize': 16,
    'lineHeight': 24,
    'fontWeight': '400',
    'letterSpacing': 0,
    'fontFamily': 'Graphik-Regular'
  },
  'bodyStrong': {
    'fontSize': 16,
    'lineHeight': 24,
    'fontWeight': '500',
    'letterSpacing': 0,
    'fontFamily': 'Graphik-Medium'
  },
  'label': {
    'fontSize': 14,
    'lineHeight': 20,
    'fontWeight': '500',
    'letterSpacing': 0,
    'fontFamily': 'Graphik-Medium'
  },
  'caption': {
    'fontSize': 12,
    'lineHeight': 16,
    'fontWeight': '400',
    'letterSpacing': 0.04,
    'fontFamily': 'Graphik-Regular'
  }
} as const;

export const motion = { duration: {
  'fast': 120,
  'base': 200,
  'slow': 320
}, spring: {
  'gentle': {
    'damping': 18,
    'stiffness': 180
  },
  'snappy': {
    'damping': 22,
    'stiffness': 320
  }
} } as const;

export const elevation = {
  'sm': {
    'shadowColor': '#000000',
    'shadowOpacity': 0.08,
    'shadowRadius': 4,
    'shadowOffset': {
      'width': 0,
      'height': 1
    },
    'elevation': 1
  },
  'md': {
    'shadowColor': '#000000',
    'shadowOpacity': 0.12,
    'shadowRadius': 12,
    'shadowOffset': {
      'width': 0,
      'height': 4
    },
    'elevation': 4
  },
  'lg': {
    'shadowColor': '#000000',
    'shadowOpacity': 0.16,
    'shadowRadius': 24,
    'shadowOffset': {
      'width': 0,
      'height': 8
    },
    'elevation': 8
  }
} as const;

export const sizing = {
  'touchTarget': 44,
  'avatarSm': 32,
  'avatarMd': 40,
  'avatarLg': 56,
  'iconSm': 16,
  'iconMd': 20,
  'iconLg': 24,
  'controlHeight': 48
} as const;
