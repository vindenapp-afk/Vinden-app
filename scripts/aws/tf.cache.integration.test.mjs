// Opt-in integration test for the shared provider cache: real Terraform in the
// runner image, the real staging lock file, throwaway configs, `-backend=false`.
// No AWS access. Needs Docker, the runner image and registry access (the first
// run downloads hashicorp/aws once, ~675 MB, into the cache directory).
//   HATCH_TF_CACHE_IT=1 node --test scripts/aws/tf.cache.integration.test.mjs
// HATCH_TF_CACHE_IT_DIR (default: <repo>/.local/tf-cache-it) keeps the cache
// between runs; the per-run workspaces are removed afterwards.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

import { RUNNER_IMAGE, pluginCache } from './tf.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENABLED = process.env.HATCH_TF_CACHE_IT === '1';
const BASE = resolve(process.env.HATCH_TF_CACHE_IT_DIR || join(ROOT, '.local', 'tf-cache-it'));
const LOCK = join(ROOT, 'infra', 'terraform', 'environments', 'staging', '.terraform.lock.hcl');
const MAIN_TF = 'terraform {\n  required_providers {\n    aws = { source = "hashicorp/aws", version = "~> 5.0" }\n  }\n}\n';

const awsBlock = (file) => {
  const t = readFileSync(file, 'utf8');
  const start = t.indexOf('provider "registry.terraform.io/hashicorp/aws"');
  return t.slice(start, t.indexOf('\n}', start));
};

function workspace(name, lockText) {
  const dir = join(BASE, 'work', name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'main.tf'), MAIN_TF);
  if (lockText === undefined) copyFileSync(LOCK, join(dir, '.terraform.lock.hcl'));
  else writeFileSync(join(dir, '.terraform.lock.hcl'), lockText);
  return dir;
}

function terraform(dir, args, entrypoint) {
  const cache = pluginCache({ HATCH_TF_PLUGIN_CACHE: join(BASE, 'cache') }, '');
  mkdirSync(cache.host, { recursive: true });
  const entry = entrypoint ? ['--entrypoint', entrypoint] : [];
  return spawnSync('docker', ['run', '--rm', '-v', `${dir}:/tf`, '-w', '/tf', ...cache.args, ...entry, RUNNER_IMAGE, ...args], {
    encoding: 'utf8',
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  });
}

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    out.push(p);
    if (e.isDirectory()) walk(p, out);
  }
  return out;
}

test('shared provider cache: reuse, checksum enforcement, isolation', { skip: !ENABLED && 'set HATCH_TF_CACHE_IT=1' }, () => {
  try {
    const a = workspace('a');
    let r = terraform(a, ['init', '-backend=false', '-input=false', '-no-color']);
    assert.equal(r.status, 0, r.stderr);

    // A second directory installs from the cache and only links to it.
    const b = workspace('b');
    r = terraform(b, ['init', '-backend=false', '-input=false', '-no-color']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /from the shared cache directory/);
    // Checked inside the container: Windows cannot lstat the Linux link.
    r = terraform(b, ['-c', 'readlink .terraform/providers/registry.terraform.io/hashicorp/aws/*/linux_amd64'], 'sh');
    assert.equal(r.status, 0, 'workspace holds a link, not a copy');
    assert.match(r.stdout, /^\/tf-plugin-cache\//);
    r = terraform(b, ['validate', '-no-color']);
    assert.equal(r.status, 0, r.stderr);

    // The lock file stays authoritative and unchanged.
    assert.equal(awsBlock(join(b, '.terraform.lock.hcl')), awsBlock(LOCK));

    // A lock file whose checksums do not match the cached package is refused.
    const tampered = awsBlock(LOCK)
      .split('\n')
      .filter((l) => !/"zh:/.test(l))
      .map((l) => l.replace(/"h1:[^"]+"/, '"h1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="'))
      .join('\n') + '\n}\n';
    const c = workspace('c', tampered);
    r = terraform(c, ['init', '-backend=false', '-input=false', '-no-color']);
    assert.notEqual(r.status, 0, 'init must fail on a checksum mismatch');

    // Isolation: the cache holds provider packages only, never state or plans.
    const stray = walk(join(BASE, 'cache')).filter((p) => /\.tfstate|tfplan|terraform\.tfvars|\.terraform\.lock\.hcl$/.test(p));
    assert.deepEqual(stray, []);
    assert.ok(!existsSync(join(BASE, 'cache', '.hatch-init.lock')));
  } finally {
    rmSync(join(BASE, 'work'), { recursive: true, force: true });
  }
});
