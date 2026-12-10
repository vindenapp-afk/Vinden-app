#!/usr/bin/env node
/**
 * check-contrast: key text/background pairs must meet WCAG AA in light and
 * dark. Moved here from the former design-system package. It now reads the
 * real theme objects the app renders with:
 *
 *   base     src/ui/theme (the UI kit, same pairs the old tokens.json check used)
 *   branded  src/brand/brandTheme (Vinden brand colours on top; what users see)
 *
 *   npm run check:contrast -w apps/mobile
 *
 * The TS sources are transpiled in memory with the `typescript` package the
 * repo already has. `@shopify/restyle` is stubbed: only `createTheme` (an
 * identity function) is reached from the theme files, and the real package
 * pulls in react-native, which cannot load in Node.
 */
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const MOBILE = join(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const ts = require('typescript')
const Module = require('node:module')

const STUBS = { '@shopify/restyle': { createTheme: (t) => t } }
const origResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, ...rest) {
  if (request in STUBS) return request
  if (request.startsWith('.') && parent?.filename?.endsWith('.ts')) {
    for (const ext of ['.ts', '.tsx']) {
      try { return origResolve.call(this, request + ext, parent, ...rest) } catch {}
    }
  }
  return origResolve.call(this, request, parent, ...rest)
}
for (const [name, exports] of Object.entries(STUBS)) {
  require.cache[name] = { id: name, filename: name, loaded: true, exports }
}
for (const ext of ['.ts', '.tsx']) {
  Module._extensions[ext] = (mod, filename) => {
    const out = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
      fileName: filename,
    })
    mod._compile(out.outputText, filename)
  }
}

const { theme } = require(join(MOBILE, 'src/ui/theme/theme.ts'))
const { darkTheme } = require(join(MOBILE, 'src/ui/theme/darkTheme.ts'))
const { lightTheme, darkBrandTheme } = require(join(MOBILE, 'src/brand/brandTheme.ts'))

function lum(hex) {
  const h = hex.replace('#', '').slice(0, 6)
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
function ratio(a, b) {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

// [label, fg, bg, min]. 4.5 = AA normal text, 3.0 = AA large text / UI.
const pairs = (t, brand) => {
  const c = t.colors
  const list = [
    ['text / bg', c.text, c.bg, 4.5],
    ['textMuted / bg', c.textMuted, c.bg, 4.5],
    ['textSubtle / bg (placeholder)', c.textSubtle, c.bg, 3.0],
    ['onAccent / accent', c.onAccent, c.accent, 3.0],
    ['onDanger / danger', c.onDanger, c.danger, 3.0],
    ['accentText / bg', c.accentText, c.bg, 4.5],
    ['border / bg', c.border, c.bg, 1.15],
  ]
  if (brand) {
    const a = t.controlColors.accent
    list.push(
      ['button solid fg / bg', a.solid.fg, a.solid.bg, 4.5],
      ['button soft fg / bg', a.soft.fg, a.soft.bg, 4.5],
      ['accentText / accentSubtle', c.accentText, c.accentSubtle, 4.5],
    )
  }
  return list
}

let failures = 0
for (const [name, t, brand] of [
  ['BASE LIGHT', theme, false],
  ['BASE DARK', darkTheme, false],
  ['BRANDED LIGHT', lightTheme, true],
  ['BRANDED DARK', darkBrandTheme, true],
]) {
  console.log(`\n${name}`)
  for (const [label, fg, bg, min] of pairs(t, brand)) {
    if (typeof fg !== 'string' || typeof bg !== 'string' || !fg.startsWith('#') || !bg.startsWith('#')) {
      failures++
      console.log(`  ✖ ${label.padEnd(30)} not a hex colour (${fg} on ${bg})`)
      continue
    }
    const r = ratio(fg, bg)
    const ok = r >= min
    if (!ok) failures++
    console.log(`  ${ok ? '✓' : '✖'} ${label.padEnd(30)} ${r.toFixed(2)} (min ${min})`)
  }
}

if (failures) {
  console.error(`\n✖ check-contrast: ${failures} pair(s) below their WCAG target.`)
  process.exit(1)
}
console.log('\n✓ check-contrast: all checked pairs meet their WCAG target')
