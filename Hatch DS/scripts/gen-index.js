#!/usr/bin/env node
/**
 * gen-index — rebuilds the Atoms + Components tables in INDEX.md from spec
 * frontmatter, so the registry Claude relies on can never drift.
 *
 *   node scripts/gen-index.js   (also: npm run gen:index)
 *
 * Fills the content between the AUTOGEN markers in INDEX.md.
 */
const fs = require('fs');
const path = require('path');
const { parseFrontmatter } = require('./_frontmatter');

const ROOT = path.join(__dirname, '..');
const INDEX = path.join(ROOT, 'INDEX.md');

function collect(dir) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs).filter((f) => f.endsWith('.md')).map((f) => {
    const { data } = parseFrontmatter(path.join(abs, f));
    return { ...data, spec: `${dir}/${f}` };
  }).sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

const atoms = collect('specs/atoms');
const components = collect('specs/components');

const atomRows = atoms.map((a) => {
  const vs = [...(a.variants || []), ...(a.sizes || [])].join(' · ') || '—';
  return `| ${a.name} | ${a._desc || ''} | ${vs} | \`${a.spec}\` | \`${a.code}\` |`;
}).join('\n');

const compRows = components.map((c) => {
  const composed = (c.atoms || []).join(', ') || '—';
  const st = (c.variants || c.states || []).join('/') || '—';
  return `| ${c.name} | ${composed} | ${st} | \`${c.spec}\` | \`${c.code}\` |`;
}).join('\n');

const atomsBlock = `| Atom | Purpose | Variants / sizes | Spec | Code |
|------|---------|------------------|------|------|
${atomRows}`;

const compBlock = `| Component | Composed of | Variants / states | Spec | Code |
|-----------|-------------|-------------------|------|------|
${compRows}`;

function replaceBlock(src, tag, content) {
  const re = new RegExp(`(<!-- AUTOGEN:${tag}:start -->)[\\s\\S]*?(<!-- AUTOGEN:${tag}:end -->)`);
  if (!re.test(src)) throw new Error(`Missing AUTOGEN:${tag} markers in INDEX.md`);
  return src.replace(re, `$1\n${content}\n$2`);
}

let src = fs.readFileSync(INDEX, 'utf8');
src = replaceBlock(src, 'atoms', atomsBlock);
src = replaceBlock(src, 'components', compBlock);
fs.writeFileSync(INDEX, src);
console.log(`✓ gen-index: ${atoms.length} atoms, ${components.length} components written to INDEX.md`);
