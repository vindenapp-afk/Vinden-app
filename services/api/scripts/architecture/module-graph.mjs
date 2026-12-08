#!/usr/bin/env node
/* global process, console */
/**
 * Architecture map of the backend, generated from the code (not hand-drawn):
 *
 *   node scripts/architecture/module-graph.mjs            # writes docs/architecture/generated/module-map.md
 *   node scripts/architecture/module-graph.mjs --check    # exit 1 if the committed map is stale
 *   node scripts/architecture/module-graph.mjs --json     # raw data on stdout
 *
 * For every feature module (src/modules/<name>) it records:
 *   - Nest-level dependencies: identifiers in the @Module({ imports: [...] }) array
 *   - source-level dependencies on other modules, split into barrel imports
 *     (`../content`) and deep imports into another module's files
 *     (`../realtime/realtime-emitter.service`), which bypass its public surface
 *   - infra/ and domain/ folders it uses (technical plumbing vs shared business rules)
 *   - Prisma models it reads/writes (`this.prisma.<model>`, `tx.<model>`, ...)
 *   - BullMQ queues it produces to (@InjectQueue) and consumes (@Processor)
 *   - routes (HTTP decorators) and providers
 *
 * Only structural facts: no line or test counts, which change with every
 * commit and would make parallel branches conflict on the generated file.
 *
 * It also lists the domain/ folders (shared business rules) and which modules use them,
 * and any import cycles between modules. Uses the TypeScript compiler API, so it
 * sees real import declarations, not text that merely looks like one.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const BACKEND = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(BACKEND, 'src');
const MODULES = join(SRC, 'modules');
// Shared folders outside the feature modules: technical plumbing and shared business rules.
const SHARED_ROOTS = ['infra', 'domain'];
const OUT = resolve(BACKEND, '..', '..', 'docs', 'architecture', 'generated', 'module-map.md');

// A shared folder is named `<root>/<folder>`; infra/* is plumbing, domain/* is business rules.
const isInfra = (name) => name.startsWith('infra/');

const posix = (p) => p.split(sep).join('/');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts') && !p.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

function ownerOf(file) {
  const rel = posix(relative(SRC, file));
  let m = /^modules\/([^/]+)\//.exec(rel);
  if (m) return { kind: 'module', name: m[1] };
  m = /^(infra|domain)\/([^/]+)\//.exec(rel);
  if (m) return { kind: 'lib', name: `${m[1]}/${m[2]}` };
  m = /^([^/]+)\//.exec(rel);
  return { kind: 'other', name: m ? m[1] : rel };
}

function resolveImport(fromFile, spec) {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(fromFile), spec);
  for (const c of [`${base}.ts`, join(base, 'index.ts'), base]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return `${base}.ts`;
}

function analyse() {
  const files = walk(SRC);
  const modules = {};
  const libUse = {};
  const ensure = (name) =>
    (modules[name] ??= {
      name, files: 0, specs: 0, loc: 0, routes: 0, providers: new Set(),
      nestImports: new Set(), barrelDeps: new Set(), deepDeps: new Map(),
      lib: new Set(), models: new Set(), produces: new Set(), consumes: new Set(),
    });

  for (const file of files) {
    const owner = ownerOf(file);
    const text = readFileSync(file, 'utf8');
    const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const isSpec = /\.spec\.ts$/.test(file);

    if (owner.kind === 'module') {
      const m = ensure(owner.name);
      m.files += 1;
      if (isSpec) m.specs += 1;
      else m.loc += text.split('\n').length;
    }

    const visit = (node) => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && !isSpec) {
        const target = resolveImport(file, node.moduleSpecifier.text);
        if (target) {
          const to = ownerOf(target);
          if (owner.kind === 'module' && to.kind === 'module' && to.name !== owner.name) {
            const rel = posix(relative(join(MODULES, to.name), target));
            const isBarrel = rel === 'index.ts';
            if (isBarrel) modules[owner.name].barrelDeps.add(to.name);
            else {
              const key = `${to.name}/${rel.replace(/\.ts$/, '')}`;
              const list = modules[owner.name].deepDeps.get(key) ?? [];
              list.push(posix(relative(BACKEND, file)));
              modules[owner.name].deepDeps.set(key, list);
            }
          }
          if (to.kind === 'lib') {
            const who = owner.kind === 'module' ? `modules/${owner.name}` : owner.kind === 'lib' ? owner.name : owner.name;
            if (!(owner.kind === 'lib' && owner.name === to.name)) {
              (libUse[to.name] ??= new Set()).add(who);
              if (owner.kind === 'module') modules[owner.name].lib.add(to.name);
            }
          }
        }
      }
      if (owner.kind === 'module' && !isSpec) {
        const m = modules[owner.name];
        if (ts.isDecorator(node) && ts.isCallExpression(node.expression)) {
          const name = node.expression.expression.getText(src);
          const arg0 = node.expression.arguments[0]?.getText(src);
          if (/^(Get|Post|Put|Patch|Delete)$/.test(name)) m.routes += 1;
          if (name === 'Processor' && arg0) m.consumes.add(arg0.replace(/^QUEUES\./, ''));
          if (name === 'InjectQueue' && arg0) m.produces.add(arg0.replace(/^QUEUES\./, ''));
          if (name === 'Module') {
            const obj = node.expression.arguments[0];
            if (obj && ts.isObjectLiteralExpression(obj)) {
              for (const p of obj.properties) {
                if (!ts.isPropertyAssignment(p) || !ts.isArrayLiteralExpression(p.initializer)) continue;
                const key = p.name.getText(src);
                for (const el of p.initializer.elements) {
                  const id = ts.isIdentifier(el) ? el.text : null;
                  if (key === 'imports' && id && /Module$/.test(id)) m.nestImports.add(id);
                  if (key === 'providers' && id) m.providers.add(id);
                }
              }
            }
          }
        }
        // this.prisma.<model>.x / tx.<model>.x / prisma.<model>.x
        if (ts.isPropertyAccessExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
          const inner = node.expression;
          const root = inner.expression.getText(src);
          if (/(^|\.)(prisma|tx|db)$/.test(root)) {
            const model = inner.name.text;
            if (/^[a-z][A-Za-z]+$/.test(model) && !model.startsWith('$')) m.models.add(model);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(src);
  }

  // module-level cycles (barrel + deep source deps)
  const edges = {};
  for (const m of Object.values(modules)) {
    edges[m.name] = new Set([...m.barrelDeps, ...[...m.deepDeps.keys()].map((k) => k.split('/')[0])]);
  }
  const cycles = [];
  const seen = new Set();
  const stack = [];
  const onStack = new Set();
  const dfs = (n) => {
    seen.add(n); stack.push(n); onStack.add(n);
    for (const t of edges[n] ?? []) {
      if (onStack.has(t)) {
        const c = stack.slice(stack.indexOf(t)).concat(t).join(' → ');
        if (!cycles.includes(c)) cycles.push(c);
      } else if (!seen.has(t)) dfs(t);
    }
    stack.pop(); onStack.delete(n);
  };
  for (const n of Object.keys(edges).sort()) if (!seen.has(n)) dfs(n);

  // models touched by more than one module
  const modelOwners = {};
  for (const m of Object.values(modules)) for (const model of m.models) (modelOwners[model] ??= []).push(m.name);

  return { modules, libUse, cycles, modelOwners };
}

function render({ modules, libUse, cycles, modelOwners }) {
  const list = Object.values(modules).sort((a, b) => a.name.localeCompare(b.name));
  const L = [];
  L.push('<!-- Generated by services/api/scripts/architecture/module-graph.mjs — do not edit by hand. -->');
  L.push('# Backend module map (generated)', '');
  L.push('Regenerate: `node services/api/scripts/architecture/module-graph.mjs`. CI fails if this file is stale.', '');
  L.push('## Dependency graph', '', 'Solid arrow: import through the module\'s barrel (`../<module>`). Dashed: deep import into another module\'s files.', '');
  L.push('```mermaid', 'flowchart LR');
  for (const m of list) {
    for (const d of [...m.barrelDeps].sort()) L.push(`  ${m.name} --> ${d}`);
    for (const d of [...new Set([...m.deepDeps.keys()].map((k) => k.split('/')[0]))].sort()) L.push(`  ${m.name} -.-> ${d}`);
  }
  L.push('```', '');
  L.push('## Modules', '');
  L.push('| Module | Routes | Providers | Depends on (barrel) | Deep imports | infra/ and domain/ used | Queues produced / consumed |');
  L.push('|---|---:|---:|---|---|---|---|');
  for (const m of list) {
    const deep = [...m.deepDeps.keys()].sort().map((k) => `\`${k}\``).join('<br>') || '—';
    const lib = [...m.lib].sort().map((l) => (isInfra(l) ? l : `**${l}**`)).join(', ') || '—';
    const q = `${[...m.produces].sort().join(', ') || '—'} / ${[...m.consumes].sort().join(', ') || '—'}`;
    L.push(`| ${m.name} | ${m.routes} | ${m.providers.size} | ${[...m.barrelDeps].sort().join(', ') || '—'} | ${deep} | ${lib} | ${q} |`);
  }
  L.push('', 'Bold entries are shared business rules in `src/domain/` (see below).', '');
  L.push('## Shared business rules (src/domain)', '');
  L.push('| domain/ folder | Used by |', '|---|---|');
  for (const name of Object.keys(libUse).filter((n) => !isInfra(n)).sort()) {
    L.push(`| ${name} | ${[...libUse[name]].sort().join(', ')} |`);
  }
  // Folders with no source files are ignored: `git mv` leaves empty directories
  // behind locally that a fresh checkout (CI) does not have.
  const unused = SHARED_ROOTS.flatMap((root) =>
    readdirSync(join(SRC, root))
      .filter((d) => statSync(join(SRC, root, d)).isDirectory() && walk(join(SRC, root, d)).length > 0)
      .map((d) => `${root}/${d}`),
  ).filter((d) => !libUse[d]);
  if (unused.length) L.push('', `infra/ and domain/ folders imported by nothing in src/: ${unused.sort().map((u) => `\`${u}\``).join(', ')}`);
  L.push('', '## Import cycles between modules', '');
  L.push(cycles.length ? cycles.map((c) => `- ${c}`).join('\n') : 'None.');
  L.push('', '## Prisma models used by more than one module', '');
  L.push('| Model | Modules |', '|---|---|');
  for (const [model, owners] of Object.entries(modelOwners).filter(([, o]) => o.length > 1).sort()) {
    L.push(`| ${model} | ${owners.sort().join(', ')} |`);
  }
  L.push('');
  return L.join('\n');
}

const data = analyse();
const arg = process.argv[2];
if (arg === '--json') {
  const plain = JSON.parse(JSON.stringify(data, (k, v) => (v instanceof Set ? [...v] : v instanceof Map ? Object.fromEntries(v) : v)));
  process.stdout.write(`${JSON.stringify(plain, null, 2)}\n`);
} else {
  const md = render(data);
  if (arg === '--check') {
    const current = existsSync(OUT) ? readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
    if (current !== md) {
      console.error('docs/architecture/generated/module-map.md is stale: run node services/api/scripts/architecture/module-graph.mjs');
      process.exit(1);
    }
    console.log('module map up to date');
  } else {
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, md);
    console.log(`wrote ${posix(relative(resolve(BACKEND, '..'), OUT))}`);
  }
}
