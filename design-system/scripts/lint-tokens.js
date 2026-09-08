#!/usr/bin/env node
/**
 * Token lint — fails if any raw design value leaks into src/.
 * Turns "use only tokens" from a guideline into a machine guarantee.
 *
 *   node scripts/lint-tokens.js   (also: npm run lint:tokens)
 *
 * Scans src/atoms + src/components (NOT src/theme — that's where raw values
 * are legitimately declared). TypeScript already rejects out-of-scale token
 * KEYS (e.g. padding={17}); this catches the things types can't:
 *   1. raw hex colors
 *   2. raw px-looking numbers on spacing/radius props (heuristic: value > MAX_KEY)
 *   3. direct imports of the Tier-1 primitive file
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SCAN_DIRS = ['src/atoms', 'src/components'];
const MAX_SPACING_KEY = 10; // spacing scale tops out at key 10; anything larger is a raw px leak
const MAX_RADIUS_KEY = 6;   // radius scale is 0-6 (+ full/round, non-numeric)

const HEX = /#[0-9a-fA-F]{3,8}\b/g;
const SPACING_PROP = /\b(padding|margin|gap)(Top|Bottom|Left|Right|Horizontal|Vertical|Start|End)?\s*=\s*\{\s*(\d+)\s*\}/g;
const RADIUS_PROP = /\bborder(Top|Bottom)?(Left|Right|Start|End)?[- ]?[Rr]adius\s*=\s*\{\s*(\d+)\s*\}/g;
const PRIMITIVE_IMPORT = /from ['"](\.\.\/)+theme\/tokens['"]/;

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, acc);
    else if (/\.(ts|tsx)$/.test(entry.name)) acc.push(p);
  }
  return acc;
}

/** Blank out /* block comments *\/ (incl. JSDoc) while preserving line count,
 *  so violations aren't reported for hex/values mentioned in documentation. */
function stripBlockComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

const violations = [];
for (const rel of SCAN_DIRS) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) continue;
  for (const file of walk(abs)) {
    stripBlockComments(fs.readFileSync(file, 'utf8')).split('\n').forEach((line, i) => {
      const ln = i + 1;
      const code = line.replace(/\/\/.*$/, ''); // ignore line comments
      let m;
      HEX.lastIndex = 0;
      while ((m = HEX.exec(code))) violations.push(`${file}:${ln}  raw hex '${m[0]}' — use a semantic color token`);
      SPACING_PROP.lastIndex = 0;
      while ((m = SPACING_PROP.exec(code))) {
        if (Number(m[3]) > MAX_SPACING_KEY) violations.push(`${file}:${ln}  raw spacing '${m[0].trim()}' — use a spacing scale key (0–${MAX_SPACING_KEY})`);
      }
      RADIUS_PROP.lastIndex = 0;
      while ((m = RADIUS_PROP.exec(code))) {
        if (Number(m[3]) > MAX_RADIUS_KEY) violations.push(`${file}:${ln}  raw radius '${m[0].trim()}' — use a radius scale key (0–${MAX_RADIUS_KEY} or "full")`);
      }
      if (PRIMITIVE_IMPORT.test(code)) violations.push(`${file}:${ln}  imports Tier-1 primitives — use semantic tokens, not theme/tokens`);
    });
  }
}

if (violations.length) {
  console.error(`\n✖ token-lint: ${violations.length} violation(s)\n`);
  violations.forEach((v) => console.error('  ' + v));
  console.error('\nSee tokens/tokens.md for the allowed semantic tokens.\n');
  process.exit(1);
}
console.log('✓ token-lint: no raw values in src/atoms or src/components');
