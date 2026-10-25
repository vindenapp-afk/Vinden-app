// Tests for scripts/aws/tf.mjs. No AWS access and no Terraform runs:
//   node --test scripts/aws/tf.test.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  checkStateRm,
  EXPECTED_IDENTITY,
  RUNNER_DOCKERFILE,
  RUNNER_IMAGE,
  TF_PROFILE,
  WrapperError,
  authMode,
  checkIdentity,
  containerEnv,
  expectedIdentity,
  PLUGIN_CACHE_MOUNT,
  pluginCache,
  refreshCheckConfig,
  renderAwsConfig,
  tryInitLock,
  withInitLock,
} from './tf.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WRAPPER = join(ROOT, 'scripts', 'aws', 'tf.mjs');
const SENTINEL = 'SENTINEL-not-a-real-secret-7f3a';

const USER_CONFIG = [
  '[profile vinden-admin]',
  'login_session = arn:aws:iam::756148745844:user/vinden-admin',
  'region = ap-south-1',
  '',
].join('\r\n');

// ── Runner image ────────────────────────────────────────────────────────────

test('runner image is built only from digest-pinned images', () => {
  const froms = RUNNER_DOCKERFILE.split('\n').filter((l) => l.startsWith('FROM '));
  assert.equal(froms.length, 2);
  for (const f of froms) assert.match(f, /@sha256:[0-9a-f]{64}/);
  assert.match(RUNNER_DOCKERFILE, /hashicorp\/terraform:1\.9\.8@sha256:/);
  assert.match(RUNNER_DOCKERFILE, /aws-cli:2\.37\.12@sha256:/);
  assert.match(RUNNER_IMAGE, /^hatch-tf-runner:[0-9a-f]{12}$/);
});

// ── AWS config overlay ──────────────────────────────────────────────────────

test('overlay adds a credential_process profile that calls the source profile', () => {
  const out = renderAwsConfig(USER_CONFIG, 'vinden-admin', 'ap-south-1');
  assert.ok(!out.includes('\r'), 'CRLF is normalised');
  assert.match(out, /\[profile vinden-admin\]\nlogin_session = /, 'source profile is kept');
  assert.match(
    out,
    new RegExp(`\\[profile ${TF_PROFILE}\\]\\ncredential_process = aws configure export-credentials --profile vinden-admin --format process\\nregion = ap-south-1\\n$`),
  );
});

test('overlay replaces an existing hatch-tf section and keeps what follows', () => {
  const cfg = `${USER_CONFIG}[profile ${TF_PROFILE}]\r\ncredential_process = evil\r\n[profile other]\r\nregion = eu-west-1\r\n`;
  const out = renderAwsConfig(cfg, 'vinden-admin', 'ap-south-1');
  assert.ok(!out.includes('evil'));
  assert.match(out, /\[profile other\]\nregion = eu-west-1/);
  assert.equal(out.match(new RegExp(`\\[profile ${TF_PROFILE}\\]`, 'g')).length, 1);
});

test('overlay refuses recursion and unsafe profile names', () => {
  assert.throws(() => renderAwsConfig(USER_CONFIG, TF_PROFILE, 'ap-south-1'), WrapperError);
  for (const bad of ['', 'two words', 'x;rm -rf /', 'a\nb', '$(id)']) {
    assert.throws(() => renderAwsConfig(USER_CONFIG, bad, 'ap-south-1'), WrapperError, JSON.stringify(bad));
  }
});

// ── Container environment ───────────────────────────────────────────────────

const HOST_ENV = {
  AWS_PROFILE: 'vinden-admin',
  AWS_ACCESS_KEY_ID: SENTINEL,
  AWS_SECRET_ACCESS_KEY: SENTINEL,
  AWS_SESSION_TOKEN: SENTINEL,
  AWS_CREDENTIAL_EXPIRATION: SENTINEL,
  TF_VAR_alarm_email: 'ops@example.com',
  TF_LOG: 'WARN',
  PATH: '/usr/bin',
};

test('profile mode never forwards static credentials', () => {
  const args = containerEnv(HOST_ENV, 'profile', 'ap-south-1');
  const names = args.filter((_, i) => i % 2 === 1).map((a) => a.split('=')[0]);
  for (const k of ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'AWS_CREDENTIAL_EXPIRATION']) {
    assert.ok(!names.includes(k), `${k} must not be forwarded`);
  }
  assert.ok(args.includes(`AWS_PROFILE=${TF_PROFILE}`));
  assert.ok(args.includes('AWS_CONFIG_FILE=/hatch-aws/config'));
  assert.ok(args.includes('AWS_REGION=ap-south-1'));
  assert.ok(args.includes('AWS_DEFAULT_REGION=ap-south-1'));
  assert.ok(args.includes('TF_VAR_alarm_email') && args.includes('TF_LOG'), 'TF_* are inherited by name');
  assert.ok(!args.includes('PATH'));
  assert.ok(!args.join(' ').includes(SENTINEL), 'no secret value on the docker command line');
});

test('static mode forwards AWS_* by name only, never by value', () => {
  const env = { ...HOST_ENV };
  delete env.AWS_PROFILE;
  const args = containerEnv(env, 'static', 'ap-south-1');
  assert.ok(args.includes('AWS_SECRET_ACCESS_KEY'));
  assert.ok(!args.join(' ').includes(SENTINEL));
  assert.ok(!args.some((a) => a.startsWith('AWS_PROFILE=')));
});

test('auth mode selection', () => {
  assert.equal(authMode({ AWS_PROFILE: 'p', AWS_ACCESS_KEY_ID: 'x' }), 'profile');
  assert.equal(authMode({ AWS_ACCESS_KEY_ID: 'x' }), 'static');
  assert.equal(authMode({}), 'none');
});

// ── Identity ────────────────────────────────────────────────────────────────

test('staging must be operated as vinden-admin in 756148745844', () => {
  const exp = expectedIdentity('staging', {});
  assert.deepEqual(exp, EXPECTED_IDENTITY.staging);
  checkIdentity({ Account: '756148745844', Arn: 'arn:aws:iam::756148745844:user/vinden-admin' }, exp);
  assert.throws(() => checkIdentity({ Account: '756148745844', Arn: 'arn:aws:iam::756148745844:root' }, exp), /refusing to run/);
  assert.throws(() => checkIdentity({ Account: '111111111111', Arn: 'arn:aws:iam::111111111111:user/vinden-admin' }, exp), /refusing to run/);
  assert.throws(() => checkIdentity({}, exp), /could not read/);
});

test('production runs in the shared account; HATCH_TF_EXPECTED_ARN overrides it', () => {
  assert.deepEqual(expectedIdentity('production', {}), {
    account: '756148745844',
    arn: 'arn:aws:iam::756148745844:user/vinden-admin',
  });
  assert.throws(() => expectedIdentity('qa', {}), /HATCH_TF_EXPECTED_ARN/);
  assert.deepEqual(expectedIdentity('production', { HATCH_TF_EXPECTED_ARN: 'arn:aws:iam::222222222222:user/ops' }), {
    account: '222222222222',
    arn: 'arn:aws:iam::222222222222:user/ops',
  });
  assert.throws(() => expectedIdentity('production', { HATCH_TF_EXPECTED_ARN: 'nope' }), WrapperError);
});

// ── refresh-check config ────────────────────────────────────────────────────

test('refresh-check reads the identity twice through one provider, with a wait between', () => {
  const tf = refreshCheckConfig(21);
  assert.equal(tf.match(/provider "aws"/g).length, 1);
  assert.match(tf, /sleep 1260;/);
  assert.match(tf, /data "aws_caller_identity" "after" \{\n  depends_on = \[data\.external\.wait\]/);
  assert.match(tf, /depends_on = \[data\.aws_caller_identity\.before\]/);
  assert.ok(!/resource "/.test(tf), 'no managed resources');
});

// ── CLI: syntax and fail-closed behaviour (no AWS, no Terraform) ────────────

function cli(args, env = {}) {
  const base = { ...process.env };
  for (const k of Object.keys(base)) if (/^(AWS_|TF_VAR_|HATCH_TF_)/.test(k)) delete base[k];
  return spawnSync(process.execPath, [WRAPPER, ...args], { encoding: 'utf8', env: { ...base, ...env } });
}

test('existing command syntax is still validated before anything runs', () => {
  const cases = [
    [['frobnicate'], /commands: whoami/],
    [['plan', 'qa'], /environment must be one of: staging, production/],
    [['bootstrap', 'destroy'], /usage: bootstrap/],
    [['bootstrap', 'import', '-state-out=x', 'id'], /no flags as address or id/],
    [['bootstrap', 'plan', '-auto-approve'], /only --var name=value/],
    [['bootstrap', 'state', 'rm', 'aws_iam_user.admin'], /usage: bootstrap state list/],
    [['refresh-check', '--minutes', 'soon'], /usage: refresh-check/],
  ];
  for (const [args, re] of cases) {
    const r = cli(args);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, re, args.join(' '));
  }
});

test('staging commands fail closed without credentials', () => {
  for (const args of [['plan', 'staging'], ['apply', 'staging', 'tfplan'], ['output', 'staging'], ['whoami']]) {
    const r = cli(args);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, /no AWS credentials: set AWS_PROFILE/, args.join(' '));
  }
});

test('secrets in the environment never reach stdout or stderr', () => {
  const tmp = join(ROOT, '.local', 'tf-test');
  mkdirSync(tmp, { recursive: true });
  const cfg = join(tmp, 'config');
  writeFileSync(cfg, USER_CONFIG);
  const env = {
    AWS_ACCESS_KEY_ID: SENTINEL,
    AWS_SECRET_ACCESS_KEY: SENTINEL,
    AWS_SESSION_TOKEN: SENTINEL,
    AWS_CONFIG_FILE: cfg,
  };
  // Invalid profile name: refused before Terraform or AWS is called.
  for (const args of [['output', 'staging'], ['whoami'], ['refresh-check']]) {
    const r = cli(args, { ...env, AWS_PROFILE: 'bad name' });
    assert.equal(r.status, 1, args.join(' '));
    assert.ok(!`${r.stdout}${r.stderr}`.includes(SENTINEL), args.join(' '));
  }
  const r = cli(['plan', 'qa'], env);
  assert.ok(!`${r.stdout}${r.stderr}`.includes(SENTINEL));
});

// ── Provider plugin cache ───────────────────────────────────────────────────

test('provider cache defaults to one host directory shared by every worktree', () => {
  const c = pluginCache({}, join('home', 'u'));
  assert.equal(c.host, join('home', 'u', '.cache', 'hatch-terraform', 'plugin-cache'));
  assert.deepEqual(c.args, ['-v', `${c.host}:${PLUGIN_CACHE_MOUNT}`, '-e', `TF_PLUGIN_CACHE_DIR=${PLUGIN_CACHE_MOUNT}`]);
  // Only the cache is shared: nothing points Terraform's data dir, state or plans there.
  assert.ok(!c.args.some((a) => /TF_DATA_DIR|TF_STATE|.tfstate|tfplan/.test(a)));
});

test('provider cache can be moved or switched off', () => {
  assert.equal(pluginCache({ HATCH_TF_PLUGIN_CACHE: 'off' }, 'home'), null);
});

test('a moved cache is always an absolute path (Docker reads a bare name as a named volume)', () => {
  const cwd = resolve(tmpdir(), 'work');
  assert.equal(pluginCache({ HATCH_TF_PLUGIN_CACHE: 'cache' }, 'home', cwd).host, join(cwd, 'cache'));
  assert.equal(pluginCache({ HATCH_TF_PLUGIN_CACHE: join('..', 'shared') }, 'home', cwd).host, resolve(cwd, '..', 'shared'));
  const abs = resolve(tmpdir(), 'abs-cache');
  const c = pluginCache({ HATCH_TF_PLUGIN_CACHE: abs }, 'home', cwd);
  assert.equal(c.host, abs);
  assert.equal(c.args[1], `${abs}:${PLUGIN_CACHE_MOUNT}`);
});

const tempCache = () => mkdtempSync(join(tmpdir(), 'tf-cache-'));
const lockDir = (dir) => join(dir, '.hatch-init.lock');

test('init lock is exclusive, owned, and released idempotently', () => {
  const dir = tempCache();
  try {
    const a = tryInitLock(dir, { token: 'run-a' });
    assert.ok(a && existsSync(a.path));
    assert.equal(readFileSync(join(a.path, 'owner'), 'utf8'), 'run-a');
    assert.equal(tryInitLock(dir, { token: 'run-b' }), null, 'a second init must wait');
    a.release();
    assert.ok(!existsSync(lockDir(dir)));
    a.release(); // second call is a no-op, not an error
    assert.ok(tryInitLock(dir), 'free once released');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a stale lock is taken over, and its old owner cannot delete the new lock', () => {
  const dir = tempCache();
  try {
    const old = tryInitLock(dir, { token: 'crashed' });
    const past = new Date(Date.now() - 31 * 60_000);
    utimesSync(old.path, past, past);
    const fresh = tryInitLock(dir, { token: 'current' });
    assert.ok(fresh, 'taken over after 30 min');
    old.release(); // the old run wakes up late: must leave the new lock alone
    assert.equal(readFileSync(join(lockDir(dir), 'owner'), 'utf8'), 'current');
    fresh.release();
    assert.ok(!existsSync(lockDir(dir)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the run's own error is not masked by lock cleanup", () => {
  const dir = tempCache();
  try {
    const env = { HATCH_TF_PLUGIN_CACHE: dir };
    assert.throws(() => withInitLock(() => { throw new Error('terraform failed'); }, { env }), /terraform failed/);
    assert.ok(!existsSync(lockDir(dir)), 'released after a thrown error');
    // Even if the lock vanished underneath the run, the original error wins.
    assert.throws(() => withInitLock(() => { rmSync(lockDir(dir), { recursive: true }); throw new Error('boom'); }, { env }), /boom/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A child process exercises the paths a `finally` cannot cover.
function lockChild(dir, body) {
  const url = pathToFileURL(join(ROOT, 'scripts', 'aws', 'tf.mjs')).href;
  const code = `import { withInitLock } from ${JSON.stringify(url)};
const env = { HATCH_TF_PLUGIN_CACHE: ${JSON.stringify(dir)} };
${body}`;
  return spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
}

test('a Docker or runner-image failure exits before any lock exists', () => {
  const dir = tempCache();
  try {
    let created = false;
    const r = lockChild(dir, `withInitLock(() => {}, { env, prepare: () => process.exit(7) });`);
    created = existsSync(lockDir(dir));
    assert.equal(r.status, 7);
    assert.ok(!created, 'prepare (ensureRunner) runs before the lock is taken');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the lock is released when the run exits early (die) or is interrupted', () => {
  const dir = tempCache();
  try {
    let r = lockChild(dir, `withInitLock(() => process.exit(3), { env });`);
    assert.equal(r.status, 3);
    assert.ok(!existsSync(lockDir(dir)), 'released on process.exit (die)');
    // Signal handlers run once spawnSync returns; emit the event directly so
    // the test is portable (Windows cannot deliver SIGINT via process.kill).
    r = lockChild(dir, `withInitLock(() => { process.emit('SIGINT', 'SIGINT'); }, { env });`);
    assert.equal(r.status, 130);
    assert.ok(!existsSync(lockDir(dir)), 'released on SIGINT');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('state-rm accepts only the three staging SES identity addresses', () => {
  for (const a of [
    'module.ses[0].aws_ses_domain_identity.main',
    'module.ses[0].aws_ses_domain_dkim.main',
    'module.ses[0].aws_ses_domain_mail_from.main',
  ]) {
    assert.equal(checkStateRm('staging', a), a);
  }
});

test('state-rm refuses production, other addresses, flags and empty input', () => {
  assert.throws(() => checkStateRm('production', 'module.ses[0].aws_ses_domain_identity.main'), /only allowed on staging/);
  for (const bad of [
    'module.rds.aws_db_instance.main',
    'module.ses[0].aws_iam_user.smtp',
    'module.ses[0].aws_ses_domain_identity.main -state-out=x',
    '-state-out=x',
    'module.ses.aws_ses_domain_identity.main',
    'module.ses[0].aws_ses_domain_identity.other',
    '',
    undefined,
  ]) {
    assert.throws(() => checkStateRm('staging', bad), /only accepts the staging SES identity resources/);
  }
});
