#!/usr/bin/env node
/**
 * check-contrast — verifies key semantic text/background token pairs meet WCAG AA,
 * in BOTH light and dark, straight from tokens.json. Turns the a11y claim into a gate.
 *
 *   node scripts/check-contrast.js   (also: npm run check:contrast)
 */
const path = require('path');
const t = require(path.join(__dirname, '..', 'tokens/tokens.json'));
const P = t.primitives;

function lum(hex) {
  const h = hex.replace('#', '').slice(0, 6);
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a, b) {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

// [label, fg, bg, minRatio]. 4.5 = AA normal text, 3.0 = AA large/UI.
const bg = (mode) => (mode === 'light' ? '#ffffff' : P.neutral.dark[1]); // page-background
const pairs = (mode) => [
  ['text / bg', P.neutral[mode][12], bg(mode), 4.5],
  ['textMuted / bg', P.neutral[mode][11], bg(mode), 4.5],
  ['textSubtle / bg (placeholder)', P.neutral[mode][10], bg(mode), 3.0],
  ['onAccent / accent', '#ffffff', P.product[mode][9], 3.0],
  ['onDanger / danger', P.red[mode].contrast, P.red[mode][9], 3.0],
  ['accentText / bg', P.product[mode][11], bg(mode), 4.5],
  ['border / bg', P.neutral[mode][5], bg(mode), 1.15],
];

let failures = 0;
for (const mode of ['light', 'dark']) {
  console.log(`\n${mode.toUpperCase()}`);
  for (const [label, fg, bg, min] of pairs(mode)) {
    const r = ratio(fg, bg);
    const ok = r >= min;
    if (!ok) failures++;
    console.log(`  ${ok ? '✓' : '✖'} ${label.padEnd(30)} ${r.toFixed(2)} (min ${min})`);
  }
}

if (failures) {
  console.error(`\n✖ check-contrast: ${failures} pair(s) below WCAG AA. Adjust the token mapping.`);
  process.exit(1);
}
console.log('\n✓ check-contrast: all checked pairs meet their WCAG target');
