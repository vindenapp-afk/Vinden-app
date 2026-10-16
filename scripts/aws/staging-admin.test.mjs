// Tests for scripts/aws/staging-admin.mjs. No AWS access: a fake CLI records
// every call.   node --test scripts/aws/staging-admin.test.mjs
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

import {
  ADMIN_KEYS,
  AdminError,
  HASH_FORMAT,
  PBKDF2,
  changedKeys,
  hashPassword,
  mergeAdmin,
  parseArgs,
  passwordProblems,
  run,
  verifyPassword,
} from './staging-admin.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STAGING = { Account: '756148745844', Arn: 'arn:aws:iam::756148745844:user/vinden-admin' };
const PASSWORD = 'Staging-Test-Only-Pw-42!'; // test-only, never a real credential
const EMAIL = 'qa-admin@example.com';
const CURRENT = {
  DATABASE_URL: 'postgres://u:SENTINEL-db@host:5432/hatch?sslmode=require',
  JWT_SECRET: 'SENTINEL-jwt-fixture',
  CORS_ORIGINS: '',
  MAIL_FROM: 'Hatch <no-reply@example.com>',
};

// Vectors from test-only strings: one hashed by the backend's own
// hashPassword() (password.util.ts), one by this script. Each must verify with
// the other implementation's format/parameters.
const BACKEND_VECTOR = {
  password: 'Vector-only-not-a-credential-1!',
  hash: 'pbkdf2$210000$9raRaHpwr3IKYwqyxuiy6Q$r8ZJ0QVZYly82nRj2K1mvJXVxRvSqmVC6RV15dU0WCY',
};
const SCRIPT_VECTOR = {
  password: 'Vector-only-not-a-credential-2!',
  hash: 'pbkdf2$210000$7Qmbj0Rh4Tt-bsDE68Fajg$szRzoha61Tdau1mWNENhOQl0nZ-ZUkTO9EbTYEYqaUs',
};

/** Fake AWS CLI: answers by command, records calls, captures the put payload. */
function fakeAws({ identity = STAGING, secret = CURRENT, putFails = false } = {}) {
  const calls = [];
  let stored = JSON.stringify(secret);
  let version = 'v-current';
  const fake = (args) => {
    calls.push(args);
    const ok = (o) => ({ status: 0, stdout: JSON.stringify(o), stderr: '' });
    const [svc, op] = args;
    if (svc === 'sts') return ok(identity);
    if (op === 'get-secret-value') return ok({ SecretString: stored, VersionId: version, VersionStages: ['AWSCURRENT'] });
    if (op === 'put-secret-value') {
      if (putFails) return { status: 254, stdout: '', stderr: `An error occurred (AccessDeniedException) ${stored}` };
      const file = args[args.indexOf('--cli-input-json') + 1].replace(/^file:\/\//, '');
      fake.payloadSeen = JSON.parse(readFileSync(file, 'utf8'));
      fake.tmpFile = file;
      stored = fake.payloadSeen.SecretString;
      version = 'v-new';
      return ok({ VersionId: version, VersionStages: ['AWSCURRENT'] });
    }
    throw new Error(`unexpected aws call ${args.join(' ')}`);
  };
  fake.calls = calls;
  fake.puts = () => calls.filter((a) => a[1] === 'put-secret-value');
  return fake;
}

function harness(overrides = {}) {
  const lines = [];
  const prompts = [];
  const answers = overrides.answers ?? [PASSWORD, PASSWORD];
  const aws = overrides.aws ?? fakeAws();
  const tmpDir = mkdtempSync(join(tmpdir(), 'staging-admin-test-'));
  const deps = {
    aws,
    tmpDir,
    env: { AWS_PROFILE: 'vinden-admin', ...(overrides.env ?? {}) },
    restrict: () => {},
    log: (l) => lines.push(l),
    hiddenPrompt: async (q) => {
      prompts.push(q);
      return answers.shift();
    },
  };
  return { deps, lines, prompts, aws, tmpDir, output: () => lines.join('\n') };
}

// ── hashing ────────────────────────────────────────────────────────────────

test('PBKDF2 parameters match backend/src/lib/auth/password.util.ts', () => {
  const src = readFileSync(join(ROOT, 'backend', 'src', 'lib', 'auth', 'password.util.ts'), 'utf8');
  const num = (name) => Number(new RegExp(`const ${name} = ([\\d_]+)`).exec(src)?.[1]?.replaceAll('_', '') ?? NaN);
  assert.equal(PBKDF2.iterations, num('ITERATIONS'));
  assert.equal(PBKDF2.keyBytes, num('KEY_BYTES'));
  assert.equal(PBKDF2.saltBytes, num('SALT_BYTES'));
  assert.match(src, /hash: 'SHA-256'/);
  assert.match(src, /`pbkdf2\$\$\{ITERATIONS\}\$\$\{b64urlEncode\(salt\)\}\$\$\{b64urlEncode\(hash\)\}`/);
});

test('hashPassword produces the stored format and round-trips', async () => {
  const h = await hashPassword(PASSWORD);
  assert.match(h, HASH_FORMAT);
  assert.equal(h.split('$')[1], String(PBKDF2.iterations));
  assert.equal(Buffer.from(h.split('$')[2], 'base64url').length, PBKDF2.saltBytes);
  assert.equal(Buffer.from(h.split('$')[3], 'base64url').length, PBKDF2.keyBytes);
  assert.equal(await verifyPassword(PASSWORD, h), true);
  assert.equal(await verifyPassword(`${PASSWORD}x`, h), false);
  assert.notEqual(await hashPassword(PASSWORD), h, 'salt must be random');
});

test('verifies a hash made by the backend hashPassword()', async () => {
  assert.equal(await verifyPassword(BACKEND_VECTOR.password, BACKEND_VECTOR.hash), true);
  assert.equal(await verifyPassword('wrong', BACKEND_VECTOR.hash), false);
});

test('the script vector (checked by the backend spec) still verifies here', async () => {
  assert.equal(await verifyPassword(SCRIPT_VECTOR.password, SCRIPT_VECTOR.hash), true);
});

test('malformed stored hashes never verify', async () => {
  for (const bad of ['', 'plaintext', 'pbkdf2$0$c2FsdA$aGFzaA', 'pbkdf2$210000$c2FsdA', '$2b$12$abc', null, undefined]) {
    assert.equal(await verifyPassword(PASSWORD, bad), false, String(bad));
  }
});

// ── input validation ───────────────────────────────────────────────────────

test('password policy', () => {
  assert.deepEqual(passwordProblems(PASSWORD, EMAIL), []);
  assert.ok(passwordProblems('Short-1!', EMAIL).includes('at least 14 characters'));
  assert.ok(passwordProblems('alllowercase-long-1!', EMAIL).includes('an uppercase letter'));
  assert.ok(passwordProblems('NoDigitsHere-Long!', EMAIL).includes('a number'));
  assert.ok(passwordProblems('NoSymbolsHere1234', EMAIL).includes('a symbol'));
  assert.ok(passwordProblems('Has Space-1234567', EMAIL).includes('no whitespace'));
  assert.ok(passwordProblems('Qa-Admin-Long-123!', EMAIL).includes('not containing the email name'));
});

test('arguments: email required and validated; the password is never an argument', () => {
  assert.throws(() => parseArgs([]), AdminError);
  assert.throws(() => parseArgs(['--email', 'not-an-email']), AdminError);
  assert.throws(() => parseArgs(['--email', EMAIL, '--password', 'x']), /never an argument/);
  assert.throws(() => parseArgs(['--email', EMAIL, PASSWORD]), /never an argument/);
  assert.deepEqual(parseArgs(['--email', ' QA-Admin@Example.com ', '--dry-run']), { dryRun: true, rotate: false, email: EMAIL });
});

test('mergeAdmin keeps every other key and refuses to replace an admin without --rotate', () => {
  const hash = SCRIPT_VECTOR.hash;
  const next = mergeAdmin(CURRENT, { email: EMAIL, hash });
  assert.deepEqual(changedKeys(CURRENT, next), [...ADMIN_KEYS].sort());
  for (const k of Object.keys(CURRENT)) assert.equal(next[k], CURRENT[k]);
  const withAdmin = { ...CURRENT, ADMIN_EMAIL: 'old@example.com', ADMIN_PASSWORD_HASH: hash };
  assert.throws(() => mergeAdmin(withAdmin, { email: EMAIL, hash }), /--rotate/);
  assert.equal(mergeAdmin(withAdmin, { email: EMAIL, hash }, { rotate: true }).ADMIN_EMAIL, EMAIL);
  // Blank values (as Terraform's placeholder default would leave) are not an admin.
  assert.doesNotThrow(() => mergeAdmin({ ...CURRENT, ADMIN_EMAIL: '', ADMIN_PASSWORD_HASH: '' }, { email: EMAIL, hash }));
  assert.throws(() => mergeAdmin(CURRENT, { email: EMAIL, hash: 'plain' }), AdminError);
});

// ── run(): dry run, write, refusals ───────────────────────────────────────

test('dry run: reads only; no prompt, no hashing, no write', async () => {
  const h = harness();
  const r = await run(['--email', EMAIL, '--dry-run'], h.deps);
  assert.deepEqual(r, { written: false });
  assert.equal(h.prompts.length, 0);
  assert.equal(h.aws.puts().length, 0);
  assert.deepEqual(h.aws.calls.map((a) => a.slice(0, 2).join(' ')), ['sts get-caller-identity', 'secretsmanager get-secret-value']);
  assert.equal(readdirSync(h.tmpDir).length, 0);
  assert.doesNotMatch(h.output(), /pbkdf2\$|SENTINEL/);
});

test('write: adds only the two admin keys, verifies the read-back, prints no secret', async () => {
  const h = harness();
  const r = await run(['--email', EMAIL], h.deps);
  assert.deepEqual(r, { written: true, versionId: 'v-new' });
  assert.equal(h.prompts.length, 2);
  assert.equal(h.aws.puts().length, 1);

  const written = JSON.parse(h.aws.payloadSeen.SecretString);
  assert.equal(h.aws.payloadSeen.SecretId, 'hatch/staging/app');
  assert.deepEqual(changedKeys(CURRENT, written), [...ADMIN_KEYS].sort());
  assert.equal(written.ADMIN_EMAIL, EMAIL);
  assert.equal(await verifyPassword(PASSWORD, written.ADMIN_PASSWORD_HASH), true);

  // The password and the hash never reach the CLI arguments or the output.
  const argv = JSON.stringify(h.aws.calls);
  assert.doesNotMatch(argv, new RegExp(PASSWORD.replace(/[-!]/g, '\\$&')));
  assert.doesNotMatch(argv, /pbkdf2\$/);
  const out = h.output();
  assert.ok(!out.includes(PASSWORD));
  assert.doesNotMatch(out, /pbkdf2\$|SENTINEL/);
  assert.match(out, /password verifies against stored hash: true/);

  // The temp file is gone.
  assert.equal(existsSync(h.aws.tmpFile), false);
  assert.equal(readdirSync(h.tmpDir).length, 0);
});

test('refuses to replace an existing admin without --rotate (before prompting)', async () => {
  const aws = fakeAws({ secret: { ...CURRENT, ADMIN_EMAIL: 'old@example.com', ADMIN_PASSWORD_HASH: SCRIPT_VECTOR.hash } });
  const h = harness({ aws });
  await assert.rejects(run(['--email', EMAIL], h.deps), /--rotate/);
  assert.equal(h.prompts.length, 0);
  assert.equal(aws.puts().length, 0);
});

test('--rotate replaces the admin and still keeps every other key', async () => {
  const aws = fakeAws({ secret: { ...CURRENT, ADMIN_EMAIL: 'old@example.com', ADMIN_PASSWORD_HASH: SCRIPT_VECTOR.hash } });
  const h = harness({ aws });
  await run(['--email', EMAIL, '--rotate'], h.deps);
  const written = JSON.parse(aws.payloadSeen.SecretString);
  assert.equal(written.ADMIN_EMAIL, EMAIL);
  assert.notEqual(written.ADMIN_PASSWORD_HASH, SCRIPT_VECTOR.hash);
  for (const k of Object.keys(CURRENT)) assert.equal(written[k], CURRENT[k]);
});

test('refuses a wrong identity before reading the secret', async () => {
  const aws = fakeAws({ identity: { Account: '111111111111', Arn: 'arn:aws:iam::111111111111:user/other' } });
  const h = harness({ aws });
  await assert.rejects(run(['--email', EMAIL], h.deps), /refusing to run/);
  assert.equal(aws.calls.length, 1);
});

test('requires AWS_PROFILE (no exported static keys)', async () => {
  const h = harness();
  h.deps.env = { AWS_ACCESS_KEY_ID: 'AKIAEXAMPLE' };
  await assert.rejects(run(['--email', EMAIL], h.deps), /AWS_PROFILE/);
  assert.equal(h.aws.calls.length, 0);
});

test('weak or mismatched passwords write nothing', async () => {
  for (const answers of [['weak', 'weak'], [PASSWORD, `${PASSWORD}-different`]]) {
    const h = harness({ answers });
    await assert.rejects(run(['--email', EMAIL], h.deps), /nothing written/);
    assert.equal(h.aws.puts().length, 0);
    assert.ok(!h.output().includes(answers[0]));
  }
});

test('a secret that is not a JSON object writes nothing and is not echoed', async () => {
  for (const secret of ['SENTINEL-not-json', '[1,2]']) {
    const raw = fakeAws({});
    const h = harness({
      aws: (args) => (args[1] === 'get-secret-value' ? { status: 0, stdout: JSON.stringify({ SecretString: secret, VersionId: 'v' }), stderr: '' } : raw(args)),
    });
    const err = await run(['--email', EMAIL], h.deps).catch((e) => e);
    assert.ok(err instanceof AdminError);
    assert.doesNotMatch(err.message, /SENTINEL/);
    assert.equal(raw.puts().length, 0);
  }
});

test('a failed write reports only the AWS error code and removes the temp file', async () => {
  const aws = fakeAws({ putFails: true });
  const h = harness({ aws });
  const err = await run(['--email', EMAIL], h.deps).catch((e) => e);
  assert.match(err.message, /\(AccessDeniedException\)$/);
  assert.doesNotMatch(err.message, /SENTINEL|pbkdf2/);
  assert.equal(readdirSync(h.tmpDir).length, 0);
});
