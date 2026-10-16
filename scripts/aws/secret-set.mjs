#!/usr/bin/env node
/**
 * Set app-config keys in the staging app secret (hatch/staging/app), e.g. after
 * the custom domain and SES go live:
 *
 *   node scripts/aws/secret-set.mjs --dry-run CORS_ORIGINS=https://app-staging.vindenapp.com MAIL_FROM="Vinden <no-reply@vindenapp.com>" SMTP_URL
 *   node scripts/aws/secret-set.mjs CORS_ORIGINS=https://app-staging.vindenapp.com MAIL_FROM="Vinden <no-reply@vindenapp.com>" SMTP_URL
 *
 * Needs AWS_PROFILE (the refreshable vinden-admin login, see docs/deployment/aws.md).
 *
 * - Only the keys in KEYS can be set, each with its own format check (the
 *   backend's production config guard would otherwise refuse to boot).
 *   ADMIN_* belong to staging-admin.mjs; database, Redis and token keys are
 *   not settable here.
 * - Plain keys take KEY=value. Secret keys (SMTP_URL) take a bare KEY and are
 *   read from a hidden prompt, never from argv, env or a file.
 * - Values of secret keys are never printed. Plain values are printed.
 * - --dry-run only reads: identity, current secret, which keys would change.
 * - Every other key is preserved; the write is read back and verified.
 * - The running tasks keep the old values until they are rolled
 *   (ECS injects secrets at task start).
 */
import { webcrypto } from 'node:crypto';
import { existsSync, mkdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { EXPECTED_IDENTITY, checkIdentity } from './tf.mjs';
import { SECRET_ID, changedKeys, defaultAws, defaultHiddenPrompt, defaultRestrict } from './staging-admin.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export class SecretSetError extends Error {}

const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const isLocal = (s) => /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(s);

/** Settable keys: secret = read from a hidden prompt; check returns a problem or ''. */
export const KEYS = {
  CORS_ORIGINS: {
    secret: false,
    check(v) {
      const list = v.split(',').map((s) => s.trim());
      if (list.some((s) => s === '')) return 'empty entry in the comma-separated list';
      for (const o of list) {
        if (o.includes('*')) return 'wildcards are not allowed';
        let u;
        try {
          u = new URL(o);
        } catch {
          return `"${o}" is not an origin`;
        }
        if (u.protocol !== 'https:') return `"${o}" must use https`;
        if (u.origin !== o) return `"${o}" must be a bare origin (scheme://host[:port], no path or trailing slash)`;
        if (isLocal(o)) return `"${o}" is a local address`;
      }
      return '';
    },
  },
  MAIL_FROM: {
    secret: false,
    check(v) {
      const addr = /<([^<>\s]+)>\s*$/.exec(v)?.[1] ?? v.trim();
      if (!/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(addr)) return 'expected "Name <user@domain>" or "user@domain"';
      if (isLocal(addr) || /\.local$/i.test(addr)) return 'must be a real sending domain';
      return '';
    },
  },
  CLOUDFRONT_DOMAIN: {
    secret: false,
    check: (v) => (HOST.test(v) ? '' : 'expected a bare host name such as media-staging.vindenapp.com (no scheme, no path)'),
  },
  GOOGLE_CLIENT_ID: {
    secret: false,
    // One id or several, comma-separated (web client first, then Android/iOS).
    check: (v) =>
      v === '' || v.split(',').every((id) => /^[\w.-]+\.apps\.googleusercontent\.com$/.test(id.trim()))
        ? ''
        : 'expected <id>.apps.googleusercontent.com[,<id>…] (or empty)',
  },
  SMTP_URL: {
    secret: true,
    check(v) {
      let u;
      try {
        u = new URL(v);
      } catch {
        return 'not a URL';
      }
      if (!['smtp:', 'smtps:'].includes(u.protocol)) return 'must start with smtp:// or smtps://';
      if (isLocal(v) || /\.invalid$/i.test(u.hostname)) return 'must be a real SMTP host';
      if (!u.username || !u.password) return 'must carry credentials (user:password@)';
      return '';
    },
  },
};

export function parseArgs(argv) {
  const opts = { dryRun: false, plain: {}, secret: [] };
  for (const a of argv) {
    if (a === '--dry-run') {
      opts.dryRun = true;
      continue;
    }
    const eq = a.indexOf('=');
    const key = eq === -1 ? a : a.slice(0, eq);
    const spec = KEYS[key];
    if (!spec) throw new SecretSetError(`"${key}" cannot be set here (allowed: ${Object.keys(KEYS).join(', ')})`);
    if (key in opts.plain || opts.secret.includes(key)) throw new SecretSetError(`${key} given twice`);
    if (spec.secret) {
      if (eq !== -1) throw new SecretSetError(`${key} is secret: pass the bare name and enter the value at the hidden prompt`);
      opts.secret.push(key);
    } else {
      if (eq === -1) throw new SecretSetError(`${key} needs a value: ${key}=...`);
      const value = a.slice(eq + 1);
      const problem = spec.check(value);
      if (problem) throw new SecretSetError(`${key}: ${problem}`);
      opts.plain[key] = value;
    }
  }
  if (!Object.keys(opts.plain).length && !opts.secret.length) {
    throw new SecretSetError('usage: secret-set.mjs [--dry-run] KEY=value ... SECRET_KEY ...');
  }
  return opts;
}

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
    if (r.error) throw new SecretSetError(`could not run the AWS CLI: ${r.error.message}`);
    if (r.status !== 0) {
      const code = /An error occurred \(([^)]+)\)/.exec(r.stderr || '')?.[1];
      throw new SecretSetError(`aws ${args.slice(0, 2).join(' ')} failed${code ? ` (${code})` : ''}${secret ? '' : `: ${(r.stderr || '').trim().split('\n')[0]}`}`);
    }
    try {
      return JSON.parse(r.stdout || 'null');
    } catch {
      throw new SecretSetError(`aws ${args.slice(0, 2).join(' ')} returned unparseable output (not shown)`);
    }
  };
  const parseSecret = (res, what) => {
    let obj;
    try {
      obj = JSON.parse(res.SecretString);
    } catch {
      throw new SecretSetError(`${what} is not JSON (not shown); nothing written`);
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new SecretSetError(`${what} is not a JSON object; nothing written`);
    return obj;
  };

  if (!env.AWS_PROFILE) throw new SecretSetError('set AWS_PROFILE to the refreshable staging profile (vinden-admin); exported keys are not used');
  const id = call(['sts', 'get-caller-identity']);
  try {
    checkIdentity(id, EXPECTED_IDENTITY.staging);
  } catch (e) {
    throw new SecretSetError(e.message);
  }
  log(`identity: ${id.Arn}  secret: ${SECRET_ID}${opts.dryRun ? '  (DRY RUN: read-only)' : ''}`);

  const cur = call(['secretsmanager', 'get-secret-value', '--secret-id', SECRET_ID], { secret: true });
  const current = parseSecret(cur, 'the current secret');
  log(`current: version ${cur.VersionId}, ${Object.keys(current).length} keys`);

  for (const [k, v] of Object.entries(opts.plain)) {
    log(`  ${k}: ${current[k] === v ? 'unchanged' : `${JSON.stringify(current[k] ?? null)} -> ${JSON.stringify(v)}`}`);
  }
  for (const k of opts.secret) log(`  ${k}: ${k in current ? 'present' : 'absent'} -> new value from a hidden prompt`);

  if (opts.dryRun) {
    log('dry run complete; nothing was prompted or written.');
    return { written: false };
  }

  const values = { ...opts.plain };
  for (const k of opts.secret) {
    const v = (await hiddenPrompt(`${k} (hidden): `)).trim();
    const problem = KEYS[k].check(v);
    // The problem text never echoes the value.
    if (problem) throw new SecretSetError(`${k}: ${problem}; nothing written`);
    values[k] = v;
  }

  const next = { ...current, ...values };
  const changed = changedKeys(current, next);
  if (!changed.length) {
    log('nothing to change; nothing written.');
    return { written: false };
  }
  if (changed.some((k) => !(k in values))) throw new SecretSetError(`internal: would change ${changed.join(', ')}; nothing written`);

  mkdirSync(tmpDir, { recursive: true });
  const tmp = join(tmpDir, `.secret-put-${webcrypto.randomUUID()}.json`);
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
  const stored = parseSecret(back, 'the read-back');
  const drift = changedKeys(next, stored);
  const ok = back.VersionId === put.VersionId && drift.length === 0;
  log(`verified: version ${back.VersionId}, stored equals intended: ${drift.length === 0}`);
  if (!ok) throw new SecretSetError(`read-back verification failed${drift.length ? ` (differs: ${drift.join(', ')})` : ''}`);
  log('next: roll the services that read these keys (api, worker) so new tasks pick them up.');
  return { written: true, versionId: put.VersionId, changed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  run(process.argv.slice(2)).catch((e) => {
    console.error(`secret-set.mjs: ${e instanceof SecretSetError || e?.constructor?.name === 'AdminError' ? e.message : 'unexpected error (details withheld)'}`);
    process.exit(1);
  });
}
