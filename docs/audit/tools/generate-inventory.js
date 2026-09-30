// Generates a per-file / per-folder audit inventory for the monorepo.
const fs = require('fs')
const path = require('path')
const ROOT = 'D:/Vinden-app'

const ROOTS = [
  'backend/src', 'backend/test', 'backend/prisma', 'backend/scripts', 'backend/ai-service',
  'frontend/src', 'frontend/e2e', 'frontend/scripts',
  'mobile/app', 'mobile/src',
  'packages/api/src',
  'design-system/src', 'design-system/scripts', 'design-system/tokens',
  'infra',
]
const EXTRA_FILES = [
  'package.json', 'README.md', '.gitignore',
  'backend/package.json', 'backend/tsconfig.json', 'backend/eslint.config.mjs', 'backend/jest.config.ts',
  'frontend/package.json', 'frontend/vite.config.js', 'frontend/vitest.config.js', 'frontend/index.html',
  'mobile/package.json', 'mobile/app.json', 'mobile/tsconfig.json', 'mobile/metro.config.js', 'mobile/babel.config.js',
  '.github/workflows/ci.yml',
]
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|prisma|py|tf|yml|yaml|json|sql|sh|md)$/
const SKIP = /(node_modules|[\\/]dist[\\/]|[\\/]build[\\/]|[\\/]android[\\/]|[\\/]\.expo[\\/]|package-lock\.json|\.min\.|[\\/]public[\\/]|__snapshots__|[\\/]\.terraform[\\/])/

function walk(dir, out) {
  let ents
  try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const e of ents) {
    const p = path.join(dir, e.name)
    if (SKIP.test(p + (e.isDirectory() ? '/' : ''))) continue
    if (e.isDirectory()) walk(p, out)
    else if (CODE.test(e.name)) out.push(p)
  }
}

const files = []
for (const r of ROOTS) walk(path.join(ROOT, r), files)
for (const f of EXTRA_FILES) { const p = path.join(ROOT, f); if (fs.existsSync(p)) files.push(p) }
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/')
const all = new Set(files.map(rel))
files.sort((a, b) => rel(a).localeCompare(rel(b)))

function kindOf(r) {
  if (/\.(spec|test)\.[jt]sx?$/.test(r)) return 'test'
  if (/\.controller\.ts$/.test(r)) return 'controller'
  if (/\.service\.ts$/.test(r)) return 'service'
  if (/\.module\.ts$/.test(r)) return 'module'
  if (/\.worker\.ts$/.test(r)) return 'worker'
  if (/\.guard\.ts$/.test(r)) return 'guard'
  if (/schema\.ts$|\.dto\.ts$/.test(r)) return 'schema/dto'
  if (/\.hooks\.[jt]s$/.test(r)) return 'hooks'
  if (/Screen\.(jsx|tsx)$/.test(r)) return 'screen'
  if (/\.(jsx|tsx)$/.test(r)) return 'component/route'
  if (/\.(md)$/.test(r)) return 'doc'
  if (/\.(json|ya?ml|tf|prisma|sql)$/.test(r)) return 'config/data'
  if (/\.(ts|js|mjs|cjs)$/.test(r)) return 'module'
  return 'other'
}

function describe(src) {
  const head = src.split('\n').slice(0, 25).join('\n')
  let m = head.match(/\/\*\*?\s*([\s\S]*?)\*\//)
  if (m) {
    const line = m[1].split('\n').map((l) => l.replace(/^\s*\*?\s?/, '').trim()).filter(Boolean)[0]
    if (line) return line.slice(0, 140)
  }
  m = head.match(/^\s*\/\/\s*(.{8,})$/m)
  if (m) return m[1].slice(0, 140)
  return ''
}

function exportsOf(src) {
  const names = []
  const re = /export\s+(?:default\s+)?(?:async\s+)?(?:abstract\s+)?(?:function|class|const|let|enum|interface|type)\s+([A-Za-z0-9_$]+)/g
  let m
  while ((m = re.exec(src)) && names.length < 6) names.push(m[1])
  if (/export\s+default\s+(?!function|class|async)/.test(src) && !names.length) names.push('default')
  const total = (src.match(/export\s+(?:default\s+)?(?:async\s+)?(?:abstract\s+)?(?:function|class|const|let|enum|interface|type)\s/g) || []).length
  return { names, total }
}

const RULES = [
  ['any', /(:\s*any\b|\bas any\b|<any>)/g, 'uses `any`'],
  ['TODO', /\b(TODO|FIXME|HACK|XXX)\b/g, 'TODO/FIXME'],
  ['console', /\bconsole\.(log|debug)\(/g, 'console.log'],
  ['ts-suppress', /(@ts-ignore|@ts-nocheck|@ts-expect-error|eslint-disable)/g, 'lint/ts suppression'],
  ['raw-sql', /\$(queryRaw|executeRaw)(Unsafe)?\b/g, 'raw SQL'],
  ['html', /dangerouslySetInnerHTML|\.innerHTML\s*=|\beval\(/g, 'unsafe HTML/eval'],
  ['localhost', /https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+)/g, 'hard-coded local URL'],
  ['secret', /(password|secret|token|apikey|api_key)\s*[:=]\s*['"`][^'"`\s]{6,}['"`]/gi, 'secret-like literal'],
]

const rows = []
for (const f of files) {
  const r = rel(f)
  let src = ''
  try { src = fs.readFileSync(f, 'utf8') } catch { continue }
  const lines = src.split('\n').length
  const kind = kindOf(r)
  const ex = exportsOf(src)
  const flags = {}
  if (kind !== 'doc' && kind !== 'config/data') {
    for (const [k, re] of RULES) {
      const n = (src.match(re) || []).length
      if (n) flags[k] = n
    }
  }
  // Test-coverage pairing for backend logic files
  let hasTest = null
  if (/^backend\/src\/.*\.(service|controller|guard|worker|util)\.ts$/.test(r)) {
    hasTest = all.has(r.replace(/\.ts$/, '.spec.ts'))
  }
  if (/^(frontend\/src|mobile\/(src|app)|packages\/api\/src)\/.*\.(jsx|tsx)$/.test(r) && kind === 'screen') {
    hasTest = all.has(r.replace(/\.(jsx|tsx)$/, '.test.$1'))
  }
  rows.push({ r, lines, kind, names: ex.names, total: ex.total, desc: describe(src), flags, hasTest, bytes: src.length })
}

// ---------- write outputs ----------
const folders = {}
for (const row of rows) {
  const parts = row.r.split('/')
  const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : '.'
  ;(folders[dir] ||= []).push(row)
}
const top = (dir) => dir.split('/').slice(0, dir.startsWith('packages') ? 2 : 1).join('/')

const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ')
const flagStr = (f) => Object.entries(f).map(([k, v]) => `${k}×${v}`).join(' ')

let md = []
md.push('# Hatch / Vinden — Repository File Audit\n')
md.push(`_Generated ${new Date().toISOString().slice(0, 10)} by a static scan of ${rows.length} files (source, tests, config, infra, docs manifests). Purpose text is the file's own header comment; "—" means it has none. Flags are pattern matches, not confirmed bugs — see Findings for what was verified by hand._\n`)

// Workspace summary
const ws = {}
for (const row of rows) {
  const w = row.r.startsWith('packages/') ? 'packages/api' : row.r.split('/')[0]
  const s = (ws[w] ||= { files: 0, lines: 0, tests: 0, testLines: 0, flags: {} })
  s.files++; s.lines += row.lines
  if (row.kind === 'test') { s.tests++; s.testLines += row.lines }
  for (const [k, v] of Object.entries(row.flags)) s.flags[k] = (s.flags[k] || 0) + v
}
md.push('## Workspace summary\n')
md.push('| Workspace | Files | Lines | Test files | Test lines | Flag counts |')
md.push('|---|---:|---:|---:|---:|---|')
for (const [w, s] of Object.entries(ws).sort((a, b) => b[1].lines - a[1].lines)) {
  md.push(`| ${w} | ${s.files} | ${s.lines} | ${s.tests} | ${s.testLines} | ${esc(flagStr(s.flags))} |`)
}
md.push('')

// Folder index
md.push('## Folder index\n')
md.push('| Folder | Files | Lines | Largest file |')
md.push('|---|---:|---:|---|')
for (const dir of Object.keys(folders).sort()) {
  const fr = folders[dir]
  const big = fr.slice().sort((a, b) => b.lines - a.lines)[0]
  md.push(`| \`${dir}\` | ${fr.length} | ${fr.reduce((a, x) => a + x.lines, 0)} | ${path.basename(big.r)} (${big.lines}) |`)
}
md.push('')

// Per folder details
md.push('## Per-folder, per-file detail\n')
let lastTop = ''
for (const dir of Object.keys(folders).sort()) {
  const t = top(dir)
  if (t !== lastTop) { md.push(`\n---\n\n# ${t}\n`); lastTop = t }
  const fr = folders[dir].sort((a, b) => a.r.localeCompare(b.r))
  md.push(`\n### \`${dir}/\`  — ${fr.length} files, ${fr.reduce((a, x) => a + x.lines, 0)} lines\n`)
  md.push('| File | Lines | Kind | Exports | Purpose (from header) | Flags |')
  md.push('|---|---:|---|---|---|---|')
  for (const row of fr) {
    const fl = flagStr(row.flags) + (row.hasTest === false ? ' NO-TEST' : '') + (row.lines > 500 && row.kind !== 'doc' && row.kind !== 'test' && row.kind !== 'config/data' ? ' LARGE' : '')
    const exs = row.names.join(', ') + (row.total > row.names.length ? ` +${row.total - row.names.length}` : '')
    md.push(`| ${esc(path.basename(row.r))} | ${row.lines} | ${row.kind} | ${esc(exs) || '—'} | ${esc(row.desc) || '—'} | ${esc(fl.trim()) || ''} |`)
  }
}
const OUT = process.argv[2]
fs.writeFileSync(OUT, md.join('\n') + '\n')

// machine-readable extras for my own analysis
const big = rows.filter((x) => x.kind !== 'test' && x.kind !== 'doc' && x.kind !== 'config/data').sort((a, b) => b.lines - a.lines).slice(0, 15)
const notest = rows.filter((x) => x.hasTest === false)
const tally = (k) => rows.filter((x) => x.flags[k]).map((x) => `${x.r}(${x.flags[k]})`)
const out = {
  totalFiles: rows.length, totalLines: rows.reduce((a, x) => a + x.lines, 0),
  big: big.map((x) => `${x.r} ${x.lines}`),
  noTestCount: notest.length,
  noTestSample: notest.map((x) => x.r).slice(0, 60),
  rawSql: tally('raw-sql'), html: tally('html'), secret: tally('secret'), console: tally('console').slice(0, 40), localhost: tally('localhost').slice(0, 40),
  tsSuppress: tally('ts-suppress').slice(0, 40), todo: tally('TODO'),
  anyTop: rows.filter((x) => x.flags.any).sort((a, b) => b.flags.any - a.flags.any).slice(0, 15).map((x) => `${x.r}(${x.flags.any})`),
  noDesc: rows.filter((x) => !x.desc && x.kind !== 'test' && x.kind !== 'config/data' && x.kind !== 'doc').length,
}
fs.writeFileSync(OUT.replace(/\.md$/, '.json'), JSON.stringify(out, null, 1))
console.log(JSON.stringify({ files: rows.length, lines: out.totalLines, noTest: notest.length, noDesc: out.noDesc }))
