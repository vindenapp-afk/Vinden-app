#!/usr/bin/env node
/**
 * run-visual-diff — golden-screen verification.
 *
 *   node evals/run-visual-diff.js   (also: npm run test:visual)
 *
 * For each evals/golden/<name>/ that has BOTH figma.png (design export) and
 * actual.png (screenshot of the built screen), computes the pixel difference and
 * fails if it exceeds meta.json.threshold (default 0.02 = 2%).
 *
 * Producing actual.png (rendering the built screen to an image) is the render
 * step — wire it to Expo web + a headless screenshot (playwright/puppeteer) or
 * detox. Until a pair exists, this reports "pending" and exits 0 so CI isn't
 * blocked by a harness with no fixtures yet.
 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');
const pixelmatch = require('pixelmatch');

const GOLDEN = path.join(__dirname, 'golden');
const OUT = path.join(__dirname, 'output');

function readPng(p) {
  return PNG.sync.read(fs.readFileSync(p));
}

if (!fs.existsSync(GOLDEN)) {
  console.log('ℹ run-visual-diff: no evals/golden directory yet — nothing to check.');
  process.exit(0);
}
fs.mkdirSync(OUT, { recursive: true });

const cases = fs.readdirSync(GOLDEN, { withFileTypes: true }).filter((d) => d.isDirectory());
let ran = 0, failed = 0, pending = 0;

for (const dir of cases) {
  const base = path.join(GOLDEN, dir.name);
  const figma = path.join(base, 'figma.png');
  const actual = path.join(base, 'actual.png');
  const metaPath = path.join(base, 'meta.json');
  const threshold = fs.existsSync(metaPath) ? (JSON.parse(fs.readFileSync(metaPath, 'utf8')).threshold ?? 0.02) : 0.02;

  if (!fs.existsSync(figma) || !fs.existsSync(actual)) {
    console.log(`… ${dir.name}: pending (need figma.png + actual.png)`);
    pending++;
    continue;
  }

  const a = readPng(figma);
  const b = readPng(actual);
  if (a.width !== b.width || a.height !== b.height) {
    console.error(`✖ ${dir.name}: size mismatch ${a.width}x${a.height} vs ${b.width}x${b.height}`);
    failed++;
    continue;
  }
  const diff = new PNG({ width: a.width, height: a.height });
  const px = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.1 });
  const ratio = px / (a.width * a.height);
  fs.writeFileSync(path.join(OUT, `${dir.name}.diff.png`), PNG.sync.write(diff));
  const ok = ratio <= threshold;
  console.log(`${ok ? '✓' : '✖'} ${dir.name}: ${(ratio * 100).toFixed(2)}% diff (max ${(threshold * 100).toFixed(0)}%)`);
  ran++;
  if (!ok) failed++;
}

console.log(`\nran ${ran}, pending ${pending}, failed ${failed}`);
if (failed) process.exit(1);
