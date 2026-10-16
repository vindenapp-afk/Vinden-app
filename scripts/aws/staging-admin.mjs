#!/usr/bin/env node
/**
 * Provision the staging bootstrap admin: adds ADMIN_EMAIL and
 * ADMIN_PASSWORD_HASH to the staging app secret (hatch/staging/app) so QA can
 * sign in where email OTP and Google are off. The api task receives the two
 * keys only when Terraform's bootstrap_admin_enabled is on (api only).
 *
 *   node scripts/aws/staging-admin.mjs --email qa-admin@example.com --dry-run
 *   node scripts/aws/staging-admin.mjs --email qa-admin@example.com
 *   node scripts/aws/staging-admin.mjs --email qa-admin@example.com --rotate
 *
 * Needs AWS_PROFILE (the refreshable vinden-admin login, see docs/deployment/aws.md).
 *
 * - The password is read from a hidden prompt (twice), never from argv, env or
 *   a file, and is hashed exactly like backend/src/lib/auth/password.util.ts
 *   (PBKDF2-SHA256, 210k iterations, 16-byte salt, 32-byte key, base64url).
 * - Neither the password nor the hash is ever printed.
 * - --dry-run only reads (identity + current secret): no prompt, no hashing, no write.
 * - An existing admin is never replaced without --rotate. Every other key in
 *   the secret is preserved byte-for-byte; the write is read back and verified.
 * - The write goes through a temp file under .local/secrets/ (git-ignored),
 *   readable only by the current user, overwritten and deleted right after.
 * - Staging only: there is no production bootstrap admin.
 */
import { spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { existsSync, mkdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { EXPECTED_IDENTITY, ENV_REGION, checkIdentity } from './tf.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SECRET_ID = 'hatch/staging/app';
export const ADMIN_KEYS = ['ADMIN_EMAIL', 'ADMIN_PASSWORD_HASH'];

// Must equal backend/src/lib/auth/password.util.ts (a test enforces it).
export const PBKDF2 = { iterations: 210_000, saltBytes: 16, keyBytes: 32 };
export const HASH_FORMAT = /^pbkdf2\$[1-9]\d*\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/;

export class AdminError extends Error {}

const b64url = (bytes) => Buffer.from(bytes).toString('base64url');

async function derive(password, salt, iterations) {
  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await webcrypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, PBKDF2.keyBytes * 8);
  return new Uint8Array(bits);
}

export async function hashPassword(password) {
  const salt = webcrypto.getRandomValues(new Uint8Array(PBKDF2.saltBytes));
  return `pbkdf2$${PBKDF2.iterations}$${b64url(salt)}$${b64url(await derive(password, salt, PBKDF2.iterations))}`;
}

export async function verifyPassword(password, stored) {
  if (typeof stored !== 'string' || !HASH_FORMAT.test(stored)) return false;
  const [, iter, salt, hash] = stored.split('$');
  const expected = Buffer.from(hash, 'base64url');
  const actual = await derive(password, Buffer.from(salt, 'base64url'), Number(iter));
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw) {
  const email = String(raw ?? '').trim().toLowerCase();
  if (!EMAIL.test(email)) throw new AdminError('--email must be a valid address');
  return email;
}

/** Problems with a candidate admin password (empty = acceptable). Stricter than
 *  the app's signup rule: this account is shared by testers on a public URL. */
export function passwordProblems(password, email) {
  const p = [];
  if (password.length < 14) p.push('at least 14 characters');
  if (!/[a-z]/.test(password)) p.push('a lowercase letter');
  if (!/[A-Z]/.test(password)) p.push('an uppercase letter');
  if (!/[0-9]/.test(password)) p.push('a number');
  if (!/[^A-Za-z0-9]/.test(password)) p.push('a symbol');
  if (/\s/.test(password)) p.push('no whitespace');
  const local = email.split('@')[0];
  if (local.length >= 4 && password.toLowerCase().includes(local)) p.push('not containing the email name');
  return p;
}

export const hasAdmin = (secret) => ADMIN_KEYS.some((k) => typeof secret[k] === 'string' && secret[k] !== '');

/** Current secret + the two admin keys. Refuses to replace an existing admin
 *  unless rotate; never changes any other key. */
export function mergeAdmin(current, { email, hash }, { rotate = false } = {}) {
  if (!current || typeof current !== 'object' || Array.isArray(current)) throw new AdminError('current secret is not a JSON object');
  if (hasAdmin(current) && !rotate) {
    throw new AdminError('the secret already has a bootstrap admin; re-run with --rotate to replace it');
  }
  if (!HASH_FORMAT.test(hash)) throw new AdminError('internal: hash is not in pbkdf2 format');
  return { ...current, ADMIN_EMAIL: email, ADMIN_PASSWORD_HASH: hash };
}

/** Key names whose value differs between two secrets (never the values). */
export function changedKeys(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => before[k] !== after[k]).sort();
}

export function defaultAws(args) {
  return spawnSync('aws', [...args, '--region', ENV_REGION.staging, '--output', 'json'], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, env: { ...process.env, AWS_PAGER: '' },
  });
}

// Owner-only temp file: POSIX mode 0600; on Windows drop inherited ACEs and
// grant only the current user.
export function defaultRestrict(file) {
  if (process.platform !== 'win32') return;
  const who = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
  const r = spawnSync('icacls', [file, '/inheritance:r', '/grant:r', `${who}:F`], { encoding: 'utf8' });
  if (r.status !== 0) throw new AdminError('could not restrict the temp file permissions; nothing written');
}

export function defaultHiddenPrompt(question) {
  if (!process.stdin.isTTY) throw new AdminError('the password prompt needs an interactive terminal');
  return new Promise((resolveP, rejectP) => {
    process.stdout.write(question);
    let buf = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const finish = (fn) => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.off('data', onData);
      process.stdout.write('\n');
      fn();
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\u0003') return finish(() => rejectP(new AdminError('aborted; nothing written')));
        if (ch === '\r' || ch === '\n') return finish(() => resolveP(buf));
        if (ch === '\u0008' || ch === '\u007f') buf = buf.slice(0, -1);
        else buf += ch;
      }
    };
    process.stdin.on('data', onData);
  });
}

export function parseArgs(argv) {
  const opts = { dryRun: false, rotate: false, email: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--rotate') opts.rotate = true;
    else if (a === '--email') opts.email = argv[++i];
    else if (a.startsWith('--email=')) opts.email = a.slice('--email='.length);
    else throw new AdminError(`unexpected argument "${a}" (the password is never an argument; it is prompted)`);
  }
  if (!opts.email) throw new AdminError('usage: staging-admin.mjs --email <address> [--dry-run] [--rotate]');
  opts.email = normalizeEmail(opts.email);
  return opts;
}

/**
 * Everything injectable so tests run it against a fake AWS. Returns
 * { written, versionId? }. Throws AdminError on any refusal; nothing is
 * written unless every check before the write passed.
 */
export async function run(argv, {
  aws = defaultAws,
  hiddenPrompt = defaultHiddenPrompt,
  restrict = defaultRestrict,
  log = (l) => console.log(l),
  tmpDir = join(ROOT, '.local', 'secrets'),
  env = process.env,
} = {}) {
  const opts = parseArgs(argv);
  const call = (args, { secret = false } = {}) => {
    const r = aws(args);
    if (r.error) throw new AdminError(`could not run the AWS CLI: ${r.error.message}`);
    if (r.status !== 0) {
      const code = /An error occurred \(([^)]+)\)/.exec(r.stderr || '')?.[1];
      // Secret-bearing calls: only the AWS error code, never the CLI's text.
      throw new AdminError(`aws ${args.slice(0, 2).join(' ')} failed${code ? ` (${code})` : ''}${secret ? '' : `: ${(r.stderr || '').trim().split('\n')[0]}`}`);
    }
    try {
      return JSON.parse(r.stdout || 'null');
    } catch {
      throw new AdminError(`aws ${args.slice(0, 2).join(' ')} returned unparseable output (not shown)`);
    }
  };

  if (!env.AWS_PROFILE) throw new AdminError('set AWS_PROFILE to the refreshable staging profile (vinden-admin); exported keys are not used');
  const id = call(['sts', 'get-caller-identity']);
  try {
    checkIdentity(id, EXPECTED_IDENTITY.staging);
  } catch (e) {
    throw new AdminError(e.message);
  }
  log(`identity: ${id.Arn}  secret: ${SECRET_ID}${opts.dryRun ? '  (DRY RUN: read-only)' : ''}`);

  const cur = call(['secretsmanager', 'get-secret-value', '--secret-id', SECRET_ID], { secret: true });
  let current;
  try {
    current = JSON.parse(cur.SecretString);
  } catch {
    throw new AdminError('the current secret is not JSON (not shown); nothing written');
  }
  if (!current || typeof current !== 'object' || Array.isArray(current)) throw new AdminError('the current secret is not a JSON object; nothing written');
  log(`current: version ${cur.VersionId}, ${Object.keys(current).length} keys, bootstrap admin ${hasAdmin(current) ? 'PRESENT' : 'absent'}`);

  if (hasAdmin(current) && !opts.rotate) {
    throw new AdminError('the secret already has a bootstrap admin; re-run with --rotate to replace it (nothing written)');
  }

  if (opts.dryRun) {
    log(`would set: ${ADMIN_KEYS.join(', ')} (email ${opts.email}; password from a hidden prompt, hashed PBKDF2-SHA256 x${PBKDF2.iterations})`);
    log(`would keep: ${Object.keys(current).filter((k) => !ADMIN_KEYS.includes(k)).length} other keys unchanged`);
    log('dry run complete; nothing was prompted, hashed or written.');
    return { written: false };
  }

  const password = await hiddenPrompt(`Admin password for ${opts.email} (hidden): `);
  const problems = passwordProblems(password, opts.email);
  if (problems.length) throw new AdminError(`password rejected, needs: ${problems.join(', ')}; nothing written`);
  const again = await hiddenPrompt('Repeat the password (hidden): ');
  if (again !== password) throw new AdminError('the two entries differ; nothing written');

  const hash = await hashPassword(password);
  if (!(await verifyPassword(password, hash))) throw new AdminError('internal: hash self-check failed; nothing written');

  const next = mergeAdmin(current, { email: opts.email, hash }, { rotate: opts.rotate });
  const changed = changedKeys(current, next);
  if (changed.some((k) => !ADMIN_KEYS.includes(k))) throw new AdminError(`internal: would change ${changed.join(', ')}; nothing written`);

  mkdirSync(tmpDir, { recursive: true });
  const tmp = join(tmpDir, `.admin-put-${webcrypto.randomUUID()}.json`);
  let put;
  try {
    writeFileSync(tmp, '', { flag: 'wx', mode: 0o600 });
    restrict(tmp);
    writeFileSync(tmp, JSON.stringify({ SecretId: SECRET_ID, SecretString: JSON.stringify(next), ClientRequestToken: webcrypto.randomUUID() }));
    put = call(['secretsmanager', 'put-secret-value', '--cli-input-json', `file://${tmp}`], { secret: true });
  } finally {
    if (existsSync(tmp)) {
      writeFileSync(tmp, Buffer.alloc(statSync(tmp).size, 0));
      unlinkSync(tmp);
    }
  }
  log(`written: version ${put.VersionId}; changed keys: ${changed.join(', ')}`);

  const back = call(['secretsmanager', 'get-secret-value', '--secret-id', SECRET_ID], { secret: true });
  let stored;
  try {
    stored = JSON.parse(back.SecretString);
  } catch {
    throw new AdminError('read-back is not JSON (not shown)');
  }
  const others = changedKeys(current, stored).filter((k) => !ADMIN_KEYS.includes(k));
  const ok = back.VersionId === put.VersionId
    && others.length === 0
    && stored.ADMIN_EMAIL === opts.email
    && (await verifyPassword(password, stored.ADMIN_PASSWORD_HASH));
  log(`verified: version ${back.VersionId}, other keys unchanged: ${others.length === 0}, email matches: ${stored.ADMIN_EMAIL === opts.email}, password verifies against stored hash: ${ok}`);
  if (!ok) throw new AdminError(`read-back verification failed${others.length ? ` (changed: ${others.join(', ')})` : ''}`);
  log('next: plan/apply staging with bootstrap_admin_enabled=true, then roll the api service (see docs/deployment/aws.md).');
  return { written: true, versionId: put.VersionId };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  run(process.argv.slice(2)).catch((e) => {
    console.error(`staging-admin.mjs: ${e instanceof AdminError ? e.message : 'unexpected error (details withheld)'}`);
    process.exit(1);
  });
}
