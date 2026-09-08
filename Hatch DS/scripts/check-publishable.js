#!/usr/bin/env node
/**
 * check-publishable — verifies the package is ready to publish as a library,
 * without permanently changing anything in this repo.
 *
 *   node scripts/check-publishable.js   (also: npm run check:publishable)
 *
 * Why this exists: package.json's "main" currently points at Expo's app
 * entry (node_modules/expo/AppEntry.js) so `npm start` runs the demo
 * gallery (App.tsx). A published `@hatch/ui` needs "main"/"types" to
 * resolve to src/index.ts instead. Restructuring into a full monorepo
 * (packages/ui + packages/example) is the textbook-correct long-term fix,
 * but it touches every file path in the project (specs, scripts, docs) for
 * a concern that isn't blocking today. This script gives the same
 * confidence without that risk: it swaps "main" to the library entry,
 * runs `npm pack --dry-run` (the real packing logic npm uses on publish),
 * and swaps back — so you can verify publish-readiness on demand.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PKG_PATH = path.join(ROOT, 'package.json');
const original = fs.readFileSync(PKG_PATH, 'utf8');
const pkg = JSON.parse(original);

const libraryPkg = {
  ...pkg,
  main: 'src/index.ts',
  types: 'src/index.ts',
  private: false,
  files: ['src', 'tokens', 'specs', 'INDEX.md', 'CLAUDE.md', 'README.md', 'LICENSE'],
};

let failed = false;
try {
  fs.writeFileSync(PKG_PATH, JSON.stringify(libraryPkg, null, 2) + '\n');
  console.log('→ swapped "main" to src/index.ts (library mode) for this check only\n');
  execSync('npm pack --dry-run', { cwd: ROOT, stdio: 'inherit' });
  console.log('\n✓ check-publishable: package would pack successfully as a library');
} catch (err) {
  failed = true;
  console.error('\n✖ check-publishable: packing failed —', err.message);
} finally {
  fs.writeFileSync(PKG_PATH, original);
  console.log('→ restored package.json to local-dev mode (main=Expo AppEntry)');
}

if (failed) process.exit(1);
