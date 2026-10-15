// node --test scripts/mobile/check-release-bundle.test.mjs
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBundle, parseArgs } from './check-release-bundle.mjs';

const SENTINEL = 'SENTINEL-not-a-real-token-1b2c';
const API = 'https://api.staging.example/api/v1';

function exportDir(files) {
  const dir = mkdtempSync(join(tmpdir(), 'bundle-check-'));
  for (const [name, body] of Object.entries(files)) {
    const p = join(dir, name);
    mkdirSync(join(p, '..'), { recursive: true });
    writeFileSync(p, body);
  }
  return dir;
}

test('passes a clean release bundle with the expected API URL', () => {
  const dir = exportDir({ '_expo/static/js/android/entry-1.js': `var a="${API}",t="";` });
  const r = checkBundle({ dir, forbid: [SENTINEL], require: [API] });
  assert.equal(r.ok, true, r.problems.join('; '));
  assert.deepEqual(r.scanned, [join('_expo', 'static', 'js', 'android', 'entry-1.js')]);
});

test("ignores React Native's built-in Metro dev-server constant", () => {
  const dir = exportDir({ 'entry.js': `var o='http://localhost:8081/',a="${API}";` });
  assert.equal(checkBundle({ dir, require: [API] }).ok, true);
  const bad = exportDir({ 'entry.js': `var o='http://localhost:8088/api/v1';` });
  assert.match(checkBundle({ dir: bad }).problems.join(), /localhost API/);
});

test('fails when a dev token was inlined into the bundle', () => {
  const dir = exportDir({ 'entry.js': `var a="${API}",t="${SENTINEL}";` });
  const r = checkBundle({ dir, forbid: [SENTINEL], require: [API] });
  assert.equal(r.ok, false);
  assert.match(r.problems.join(), /forbidden value present/);
});

test('fails when the expected API URL is missing (wrong env baked in)', () => {
  const dir = exportDir({ 'entry.js': 'var a="https://other.example/api/v1";' });
  assert.match(checkBundle({ dir, require: [API] }).problems.join(), /required value missing/);
});

test('flags dev-only hosts from a local .env', () => {
  for (const host of ['http://localhost:3000/api/v1', 'http://10.0.2.2:3000', 'http://192.168.1.23:8088', 'http://172.20.0.4:3000']) {
    const dir = exportDir({ 'entry.js': `var a="${host}";` });
    assert.match(checkBundle({ dir }).problems.join(), /dev-only host present/, host);
  }
  // HTTPS public hosts and unrelated digits are fine.
  const ok = exportDir({ 'entry.js': `var a="${API}",v="10.0.20.1";` });
  assert.equal(checkBundle({ dir: ok }).ok, true);
});

test('refuses a Hermes-only export (strings are not greppable in bytecode)', () => {
  const dir = exportDir({ 'entry.hbc': 'binary' });
  const r = checkBundle({ dir, forbid: [SENTINEL] });
  assert.equal(r.ok, false);
  assert.match(r.problems.join(), /--no-bytecode/);
});

test('argument parsing requires a directory and values', () => {
  assert.deepEqual(parseArgs(['out', '--forbid', 'x', '--require', 'y']), { dir: 'out', forbid: ['x'], require: ['y'] });
  assert.throws(() => parseArgs([]), /usage/);
  assert.throws(() => parseArgs(['out', '--forbid']), /need a value/);
  assert.throws(() => parseArgs(['out', '--bogus']), /unexpected/);
});
