#!/usr/bin/env node
/**
 * validate-specs — enforces the spec↔code contract so .md and src/ can't lie.
 *
 *   node scripts/validate-specs.js   (also: npm run validate)
 *
 * For every spec: required frontmatter present, `code:` file exists and exports
 * the named component, and every referenced atom has its own spec.
 */
const fs = require('fs');
const path = require('path');
const { parseFrontmatter } = require('./_frontmatter');

const ROOT = path.join(__dirname, '..');
const errors = [];

function specFiles(dir) {
  const abs = path.join(ROOT, dir);
  return fs.existsSync(abs) ? fs.readdirSync(abs).filter((f) => f.endsWith('.md')).map((f) => path.join(dir, f)) : [];
}

const norm = (s) => String(s || '').toLowerCase().replace(/[-_\s]/g, '');
const atomSpecNames = new Set(
  specFiles('specs/atoms').map((rel) => {
    const { data } = parseFrontmatter(path.join(ROOT, rel));
    return norm(data.name);
  })
);

for (const rel of [...specFiles('specs/atoms'), ...specFiles('specs/components')]) {
  const { data } = parseFrontmatter(path.join(ROOT, rel));
  const where = rel;

  for (const req of ['name', 'kind', 'code']) {
    if (!data[req]) errors.push(`${where}: missing required frontmatter '${req}'`);
  }
  if (!data.code) continue;

  const codeAbs = path.join(ROOT, data.code);
  if (!fs.existsSync(codeAbs)) {
    errors.push(`${where}: code file not found → ${data.code}`);
  } else {
    const code = fs.readFileSync(codeAbs, 'utf8');
    const exported = new RegExp(`export\\s+(const|function|class)\\s+${data.name}\\b|export\\s*\\{[^}]*\\b${data.name}\\b`);
    if (!exported.test(code)) errors.push(`${where}: '${data.name}' is not exported from ${data.code}`);
  }

  for (const atom of data.atoms || []) {
    if (!atomSpecNames.has(norm(atom))) {
      errors.push(`${where}: references atom '${atom}' which has no spec in specs/atoms/`);
    }
  }
}

if (errors.length) {
  console.error(`\n✖ validate-specs: ${errors.length} problem(s)\n`);
  errors.forEach((e) => console.error('  ' + e));
  process.exit(1);
}
console.log('✓ validate-specs: all specs match their code and atom references');
