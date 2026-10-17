// Tests for scripts/aws/secret-set.mjs. No AWS access: a fake CLI records
// every call.   node --test scripts/aws/secret-set.test.mjs
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { KEYS, SecretSetError, parseArgs, run } from './secret-set.mjs';

const STAGING = { Account: '756148745844', Arn: 'arn:aws:iam::756148745844:user/vinden-admin' };
const SMTP = 'smtp://AKIASENTINELKEY:SENTINEL-smtp-password@email-smtp.ap-south-1.amazonaws.com:587'; // test-only
const CURRENT = {
  DATABASE_URL: 'postgres://u:SENTINEL-db@host:5432/hatch?sslmode=require',
  JWT_SECRET: 'SENTINEL-jwt-fixture',
  CORS_ORIGINS: 'https://drz54yqbiwoeg.cloudfront.net',
  SMTP_URL: 'smtp://smtp.invalid:587',
  MAIL_FROM: 'Hatch <no-reply@example.com>',
};
const APP = 'https://app-staging.vindenapp.com';

function fakeAws({ identity = STAGING, secret = CURRENT } = {}) {
  const calls = [];
  let stored = JSON.stringify(secret);
  let version = 'v-current';
  const fake = (args) => {
    calls.push(args);
    const ok = (o) => ({ status: 0, stdout: JSON.stringify(o), stderr: '' });
    const [svc, op] = args;
    if (svc === 'sts') return ok(identity);
    if (op === 'get-secret-value') return ok({ SecretString: stored, VersionId: version });
    if (op === 'put-secret-value') {
      const file = args[args.indexOf('--cli-input-json') + 1].replace(/^file:\/\//, '');
      fake.payloadSeen = JSON.parse(readFileSync(file, 'utf8'));
      stored = fake.payloadSeen.SecretString;
      version = 'v-new';
      return ok({ VersionId: version });
    }
    throw new Error(`unexpected aws call ${args.join(' ')}`);
  };
  fake.calls = calls;
  fake.puts = () => calls.filter((a) => a[1] === 'put-secret-value');
  return fake;
}

function harness({ answers = [SMTP], aws = fakeAws(), env } = {}) {
  const lines = [];
  const prompts = [];
  const tmpDir = mkdtempSync(join(tmpdir(), 'secret-set-test-'));
  const deps = {
    aws,
    tmpDir,
    env: env ?? { AWS_PROFILE: 'vinden-admin' },
    restrict: () => {},
    log: (l) => lines.push(l),
    hiddenPrompt: async (q) => {
      prompts.push(q);
      return answers.shift();
    },
  };
  return { deps, prompts, aws, tmpDir, output: () => lines.join('\n') };
}

test('CORS_ORIGINS: https bare origins only, no wildcards or local hosts', () => {
  const c = KEYS.CORS_ORIGINS.check;
  assert.equal(c(`${APP},https://drz54yqbiwoeg.cloudfront.net`), '');
  assert.match(c('*'), /wildcard/);
  assert.match(c('http://app.example.com'), /https/);
  assert.match(c(`${APP}/`), /bare origin/);
  assert.match(c(`${APP},`), /empty entry/);
  assert.match(c('https://localhost:5173'), /local/);
});

test('MAIL_FROM, CLOUDFRONT_DOMAIN, GOOGLE_CLIENT_ID and SMTP_URL formats', () => {
  assert.equal(KEYS.MAIL_FROM.check('Vinden <no-reply@vindenapp.com>'), '');
  assert.equal(KEYS.MAIL_FROM.check('no-reply@vindenapp.com'), '');
  assert.notEqual(KEYS.MAIL_FROM.check('Hatch <no-reply@hatch.local>'), '');
  assert.equal(KEYS.CLOUDFRONT_DOMAIN.check('media-staging.vindenapp.com'), '');
  assert.notEqual(KEYS.CLOUDFRONT_DOMAIN.check('https://media-staging.vindenapp.com'), '');
  assert.equal(KEYS.GOOGLE_CLIENT_ID.check(''), '');
  assert.notEqual(KEYS.GOOGLE_CLIENT_ID.check('abc'), '');
  assert.equal(KEYS.GOOGLE_CLIENT_ID.check('1-web.apps.googleusercontent.com, 1-android.apps.googleusercontent.com'), '');
  assert.notEqual(KEYS.GOOGLE_CLIENT_ID.check('1-web.apps.googleusercontent.com,evil.example'), '');
  assert.equal(KEYS.SMTP_URL.check(SMTP), '');
  assert.notEqual(KEYS.SMTP_URL.check('smtp://smtp.invalid:587'), '');
  assert.notEqual(KEYS.SMTP_URL.check('smtp://localhost:1025'), '');
  assert.notEqual(KEYS.SMTP_URL.check('smtp://email-smtp.ap-south-1.amazonaws.com:587'), '');
});

test('arguments: allow-list, secrets only by prompt, values validated up front', () => {
  assert.throws(() => parseArgs([]), SecretSetError);
  assert.throws(() => parseArgs(['DATABASE_URL=postgres://x']), /cannot be set here/);
  assert.throws(() => parseArgs(['ADMIN_EMAIL=a@b.co']), /cannot be set here/);
  assert.throws(() => parseArgs([`SMTP_URL=${SMTP}`]), /hidden prompt/);
  assert.throws(() => parseArgs(['CORS_ORIGINS']), /needs a value/);
  assert.throws(() => parseArgs(['CORS_ORIGINS=*']), /wildcard/);
  assert.throws(() => parseArgs([`CORS_ORIGINS=${APP}`, `CORS_ORIGINS=${APP}`]), /twice/);
  assert.deepEqual(parseArgs(['--dry-run', `CORS_ORIGINS=${APP}`, 'SMTP_URL']), {
    dryRun: true, plain: { CORS_ORIGINS: APP }, secret: ['SMTP_URL'],
  });
});

test('dry run: reads only; no prompt, no write, no secret values printed', async () => {
  const h = harness();
  const r = await run(['--dry-run', `CORS_ORIGINS=${APP}`, 'SMTP_URL'], h.deps);
  assert.deepEqual(r, { written: false });
  assert.equal(h.prompts.length, 0);
  assert.equal(h.aws.puts().length, 0);
  assert.equal(readdirSync(h.tmpDir).length, 0);
  assert.doesNotMatch(h.output(), /SENTINEL|smtp\.invalid/);
  assert.match(h.output(), /CORS_ORIGINS: .* -> "https:\/\/app-staging\.vindenapp\.com"/);
});

test('write: changes only the named keys, verifies the read-back, never prints the secret', async () => {
  const h = harness();
  const r = await run([`CORS_ORIGINS=${APP}`, 'MAIL_FROM=Vinden <no-reply@vindenapp.com>', 'SMTP_URL'], h.deps);
  assert.deepEqual(r, { written: true, versionId: 'v-new', changed: ['CORS_ORIGINS', 'MAIL_FROM', 'SMTP_URL'] });
  const written = JSON.parse(h.aws.payloadSeen.SecretString);
  assert.equal(h.aws.payloadSeen.SecretId, 'hatch/staging/app');
  assert.equal(written.SMTP_URL, SMTP);
  assert.equal(written.CORS_ORIGINS, APP);
  for (const k of ['DATABASE_URL', 'JWT_SECRET']) assert.equal(written[k], CURRENT[k]);
  assert.ok(!JSON.stringify(h.aws.calls).includes('SENTINEL-smtp-password'));
  assert.doesNotMatch(h.output(), /SENTINEL/);
  assert.match(h.output(), /stored equals intended: true/);
  assert.equal(readdirSync(h.tmpDir).length, 0, 'temp file removed');
});

test('a bad secret value is refused before any write, without echoing it', async () => {
  const h = harness({ answers: ['smtp://SENTINEL-user@localhost:1025'] });
  await assert.rejects(run(['SMTP_URL'], h.deps), (e) => e instanceof SecretSetError && !e.message.includes('SENTINEL'));
  assert.equal(h.aws.puts().length, 0);
});

test('refuses without AWS_PROFILE or as the wrong identity', async () => {
  await assert.rejects(run([`CORS_ORIGINS=${APP}`], harness({ env: {} }).deps), /AWS_PROFILE/);
  const wrong = harness({ aws: fakeAws({ identity: { Account: '111111111111', Arn: 'arn:aws:iam::111111111111:user/x' } }) });
  await assert.rejects(run([`CORS_ORIGINS=${APP}`], wrong.deps), /refusing to run/);
  assert.equal(wrong.aws.puts().length, 0);
});

test('no-op when the values already match', async () => {
  const h = harness({ aws: fakeAws({ secret: { ...CURRENT, CORS_ORIGINS: APP } }) });
  assert.deepEqual(await run([`CORS_ORIGINS=${APP}`], h.deps), { written: false });
  assert.equal(h.aws.puts().length, 0);
});
