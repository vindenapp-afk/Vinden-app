#!/usr/bin/env node
/**
 * Guard an exported (production) mobile bundle against values that must never
 * ship: a dev bearer token, or dev-only API hosts baked in from a local .env.
 *
 *   EXPO_PUBLIC_DEV_TOKEN=SENTINEL-x expo export --platform android --no-bytecode --output-dir out
 *   node scripts/mobile/check-release-bundle.mjs out --forbid SENTINEL-x --require https://api.example/api/v1
 *
 * Exits 1 on any forbidden hit, missing required string, or when only Hermes
 * bytecode is present (strings are not reliably greppable in .hbc; export with
 * --no-bytecode). Prints file names and counts only, never matched values
 * beyond the patterns you passed in.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Dev-only hosts that must not end up in a release bundle's API/WS config.
export const DEFAULT_FORBIDDEN_PATTERNS = [
  // :8081 is React Native's built-in Metro dev-server fallback constant, present
  // in every bundle (Libraries/Core/Devtools/getDevServer) — not app config.
  { name: 'localhost API', re: /https?:\/\/localhost:(?!8081\b)\d+/ },
  { name: 'Android emulator host (10.0.2.2)', re: /https?:\/\/10\.0\.2\.2[:/]/ },
  { name: 'plain-http private LAN host', re: /http:\/\/(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}/ },
];

function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p));
    else out.push(p);
  }
  return out;
}

export function parseArgs(argv) {
  const opts = { dir: undefined, forbid: [], require: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--forbid') opts.forbid.push(argv[++i]);
    else if (a === '--require') opts.require.push(argv[++i]);
    else if (!a.startsWith('--') && opts.dir === undefined) opts.dir = a;
    else throw new Error(`unexpected argument ${a}`);
  }
  if (!opts.dir) throw new Error('usage: check-release-bundle.mjs <exportDir> [--forbid <literal>]... [--require <literal>]...');
  if (opts.forbid.some((f) => !f) || opts.require.some((r) => !r)) throw new Error('--forbid/--require need a value');
  return opts;
}

/** Returns { ok, problems[], scanned[] } for an export directory. */
export function checkBundle({ dir, forbid = [], require = [], patterns = DEFAULT_FORBIDDEN_PATTERNS }) {
  const files = listFiles(dir);
  const js = files.filter((f) => f.endsWith('.js'));
  const hbc = files.filter((f) => f.endsWith('.hbc'));
  const problems = [];
  if (!js.length) {
    problems.push(hbc.length ? 'only Hermes bytecode found; re-export with --no-bytecode' : 'no JavaScript bundle found');
    return { ok: false, problems, scanned: [] };
  }
  const text = js.map((f) => readFileSync(f, 'utf8')).join('\n');
  for (const literal of forbid) if (text.includes(literal)) problems.push(`forbidden value present: ${literal}`);
  for (const literal of require) if (!text.includes(literal)) problems.push(`required value missing: ${literal}`);
  for (const { name, re } of patterns) if (re.test(text)) problems.push(`dev-only host present: ${name}`);
  return { ok: problems.length === 0, problems, scanned: js.map((f) => relative(dir, f)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(fileURLToPath(new URL(import.meta.url))).href && process.argv[1].endsWith('check-release-bundle.mjs')) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const r = checkBundle(opts);
    console.log(`scanned: ${r.scanned.join(', ') || '(none)'}`);
    for (const p of r.problems) console.log(`FAIL ${p}`);
    console.log(r.ok ? 'release bundle check: OK' : 'release bundle check: FAILED');
    process.exit(r.ok ? 0 : 1);
  } catch (e) {
    console.error(`check-release-bundle: ${e.message}`);
    process.exit(2);
  }
}
