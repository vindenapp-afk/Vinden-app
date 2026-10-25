#!/usr/bin/env node
/**
 * Terraform wrapper for the AWS deployment. Runs Terraform in Docker so no
 * local install is needed. Secrets are never written to disk or printed by
 * this script.
 *
 *   node scripts/aws/tf.mjs whoami
 *   node scripts/aws/tf.mjs bootstrap plan  --var budget_email=you@example.com
 *   node scripts/aws/tf.mjs bootstrap apply --var budget_email=you@example.com
 *   node scripts/aws/tf.mjs bootstrap import <address> <id> --var budget_email=...
 *   node scripts/aws/tf.mjs bootstrap state list        (read-only)
 *   node scripts/aws/tf.mjs init  <staging|production>
 *   node scripts/aws/tf.mjs plan  <env> [terraform args]
 *   node scripts/aws/tf.mjs apply <env> [terraform args]
 *   node scripts/aws/tf.mjs output <env>
 *   node scripts/aws/tf.mjs state-list <env>             (read-only)
 *   node scripts/aws/tf.mjs state-rm staging <address>    (SES identity addresses only, see below)
 *   node scripts/aws/tf.mjs refresh-check [--minutes N]  (read-only, see below)
 *
 * Credentials (docs/deployment/aws.md, "Authentication"):
 *  - Profile mode (recommended): set AWS_PROFILE to a refreshable AWS CLI
 *    profile (`aws login`, SSO). Terraform gets credentials through a
 *    generated `hatch-tf` profile whose credential_process runs
 *    `aws configure export-credentials --profile <AWS_PROFILE>` inside the
 *    container, so the AWS SDK fetches fresh short-lived credentials whenever
 *    they near expiry. Long applies (RDS, CloudFront) survive the 15-minute
 *    lifetime of `aws login` credentials. Exported AWS_ACCESS_KEY_ID /
 *    AWS_SECRET_ACCESS_KEY / AWS_SESSION_TOKEN are NOT passed in this mode.
 *  - Static mode (legacy): no AWS_PROFILE, exported AWS_* keys are passed as
 *    is. They do not refresh; a run that outlives them fails part-way.
 *
 * Environment variables for <env> runs: TF_VAR_alarm_email,
 * TF_VAR_acm_certificate_arn, TF_VAR_ses_domain, ... (any TF_VAR_*).
 */
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TF_DIR = join(ROOT, 'infra', 'terraform');
// Generated, non-secret files (AWS config overlay, refresh-check workspace).
// .local/ is git-ignored.
const LOCAL_DIR = join(ROOT, '.local');
const LOCK_TABLE = 'hatch-terraform-locks';

// Both pinned by tag AND digest (immutable). Terraform 1.9.8 is the version the
// existing state and saved plans were written with; a saved plan only applies
// with the same version. To upgrade either:
//   docker buildx imagetools inspect <image>:<version>
const TF_IMAGE =
  'hashicorp/terraform:1.9.8@sha256:18f9986038bbaf02cf49db9c09261c778161c51dcc7fb7e355ae8938459428cd';
// 2.37.12 matches the operator's installed CLI and supports `aws login`.
const AWS_CLI_IMAGE =
  'public.ecr.aws/aws-cli/aws-cli:2.37.12@sha256:ce44b800602264c12298bbf3399055a4cefdb9ed4a098abe564afe26e7071bce';

// Runner = pinned AWS CLI image + the pinned Terraform binary, so Terraform's
// credential_process can call `aws` in the same container. Built locally from
// the two digests above; the tag is derived from the Dockerfile, so changing a
// pin builds a new image.
export const RUNNER_DOCKERFILE = [
  `FROM ${TF_IMAGE} AS terraform`,
  `FROM ${AWS_CLI_IMAGE}`,
  'COPY --from=terraform /bin/terraform /usr/local/bin/terraform',
  'ENTRYPOINT ["terraform"]',
  '',
].join('\n');
export const RUNNER_IMAGE = `hatch-tf-runner:${createHash('sha256').update(RUNNER_DOCKERFILE).digest('hex').slice(0, 12)}`;

export const TF_PROFILE = 'hatch-tf';
const ENVS = ['staging', 'production'];

// Identity each environment must be operated as. Staging and production share
// one account (production's account-wide names carry the hatch-prod prefix);
// HATCH_TF_EXPECTED_ARN overrides this, e.g. for a dedicated account later.
export const EXPECTED_IDENTITY = {
  staging: { account: '756148745844', arn: 'arn:aws:iam::756148745844:user/vinden-admin' },
  production: { account: '756148745844', arn: 'arn:aws:iam::756148745844:user/vinden-admin' },
};
export const ENV_REGION = { staging: 'ap-south-1', production: 'ap-south-1' };

// Never forwarded in profile mode: they would override the refreshable profile.
const STATIC_CREDENTIAL_VARS = [
  'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'AWS_SECURITY_TOKEN',
  'AWS_CREDENTIAL_EXPIRATION',
];

export class WrapperError extends Error {}

function die(msg) {
  console.error(`tf.mjs: ${msg}`);
  process.exit(1);
}

/** 'profile' when AWS_PROFILE is set, 'static' for exported keys only, 'none'
 *  otherwise (enough for local-only commands such as `bootstrap state list`). */
export function authMode(env) {
  if (env.AWS_PROFILE) return 'profile';
  if (env.AWS_ACCESS_KEY_ID) return 'static';
  return 'none';
}

const NO_CREDENTIALS =
  'no AWS credentials: set AWS_PROFILE to a refreshable profile (`aws login --profile vinden-admin`, then $env:AWS_PROFILE="vinden-admin")';

/**
 * AWS config for the container: the operator's config (profiles, regions,
 * login_session references; no secrets) plus a `hatch-tf` profile whose
 * credential_process exports fresh credentials from the source profile. The
 * source profile is a different profile, so resolution cannot recurse.
 */
export function renderAwsConfig(userConfig, sourceProfile, region) {
  if (!/^[A-Za-z0-9_.-]+$/.test(sourceProfile ?? '')) {
    throw new WrapperError(`AWS_PROFILE "${sourceProfile}" is not a plain profile name`);
  }
  if (sourceProfile === TF_PROFILE) {
    throw new WrapperError(`AWS_PROFILE must name your own profile, not the generated "${TF_PROFILE}"`);
  }
  const lines = userConfig.replace(/\r/g, '').split('\n');
  const kept = [];
  let skipping = false;
  for (const line of lines) {
    const header = line.match(/^\s*\[\s*(?:profile\s+)?([^\]\s]+)\s*\]\s*$/);
    if (header) skipping = header[1] === TF_PROFILE;
    if (!skipping) kept.push(line);
  }
  const section = [
    `[profile ${TF_PROFILE}]`,
    `credential_process = aws configure export-credentials --profile ${sourceProfile} --format process`,
    `region = ${region}`,
  ];
  return `${kept.join('\n').trimEnd()}\n\n${section.join('\n')}\n`;
}

/** `-e NAME=value` / `-e NAME` pairs for docker run. Values of inherited
 *  variables are never placed on the command line. */
export function containerEnv(env, mode, region) {
  const args = [];
  const inherit = (k) => args.push('-e', k);
  const set = (k, v) => args.push('-e', `${k}=${v}`);
  for (const k of Object.keys(env)) {
    if (/^(TF_VAR_|TF_LOG)/.test(k)) inherit(k);
    else if (mode === 'static' && /^AWS_/.test(k) && k !== 'AWS_REGION' && k !== 'AWS_DEFAULT_REGION') inherit(k);
  }
  if (mode === 'profile') {
    set('AWS_CONFIG_FILE', '/hatch-aws/config');
    set('AWS_PROFILE', TF_PROFILE);
  }
  if (region) {
    set('AWS_REGION', region);
    set('AWS_DEFAULT_REGION', region);
  }
  return args;
}

// ── Provider plugin cache ───────────────────────────────────────────────────
// Without a cache every `.terraform/` downloads its own copy of each provider
// (hashicorp/aws is ~675 MB), once per environment directory and per worktree.
// With it, Terraform installs each version once into a host directory mounted
// at /tf-plugin-cache and links `.terraform/providers/...` to it (this works on
// Docker Desktop bind mounts). The dependency lock file still selects the
// version and checksums: a cached package that does not match it is rejected.
// State, plans and the rest of `.terraform/` stay per directory.
// HATCH_TF_PLUGIN_CACHE=<dir> moves the cache (a relative path is resolved
// against the current directory: Docker would read a bare name as a named
// volume); `off` disables it. After switching, run `init` again: existing
// provider links point into the cache.
export const PLUGIN_CACHE_MOUNT = '/tf-plugin-cache';

export function pluginCache(env, home, cwd = process.cwd()) {
  const v = env.HATCH_TF_PLUGIN_CACHE;
  if (v === 'off') return null;
  const host = v ? resolve(cwd, v) : join(home, '.cache', 'hatch-terraform', 'plugin-cache');
  return { host, args: ['-v', `${host}:${PLUGIN_CACHE_MOUNT}`, '-e', `TF_PLUGIN_CACHE_DIR=${PLUGIN_CACHE_MOUNT}`] };
}

// Terraform does not make concurrent installs into one cache safe, so every
// `init` through this wrapper holds a lock: an atomic mkdir in the cache with
// an owner token inside. plan/apply only read the cache. A lock older than
// staleMs (a crashed run) is taken over.
const INIT_LOCK = '.hatch-init.lock';
const LOCK_OWNER = 'owner';

function lockHandle(path, token) {
  let held = true;
  return {
    path,
    token,
    // Removes the lock only while this run still owns it (a run whose stale
    // lock was taken over never deletes the new owner's lock). Idempotent and
    // never throws, so it cannot mask the run's own result.
    release() {
      if (!held) return;
      held = false;
      try {
        if (readFileSync(join(path, LOCK_OWNER), 'utf8') === token) rmSync(path, { recursive: true, force: true });
      } catch {
        // Already gone or unreadable: nothing of ours to remove.
      }
    },
  };
}

export function tryInitLock(cacheHost, { now = Date.now(), staleMs = 30 * 60_000, token = `${process.pid}-${randomUUID()}` } = {}) {
  const p = join(cacheHost, INIT_LOCK);
  const claim = () => {
    mkdirSync(p);
    writeFileSync(join(p, LOCK_OWNER), token);
    return lockHandle(p, token);
  };
  try {
    return claim();
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  let age;
  try {
    age = now - statSync(p).mtimeMs;
  } catch {
    return null;
  }
  if (age <= staleMs) return null;
  rmSync(p, { recursive: true, force: true });
  try {
    return claim();
  } catch {
    return null;
  }
}

const SIGNAL_EXIT_CODES = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };

/**
 * Runs fn while holding the init lock. `prepare` (the runner image) runs
 * first, so a Docker or image failure exits before any lock exists. die()
 * calls process.exit(), which skips `finally`, so the lock is also released
 * on exit and on SIGINT/SIGTERM/SIGHUP (spawnSync defers signal handlers until
 * the child returns; the child receives the same Ctrl+C).
 */
export function withInitLock(fn, { env = process.env, home = homedir(), prepare } = {}) {
  prepare?.();
  const cache = pluginCache(env, home);
  if (!cache) return fn();
  mkdirSync(cache.host, { recursive: true });
  const deadline = Date.now() + 15 * 60_000;
  let lock;
  while (!(lock = tryInitLock(cache.host))) {
    if (Date.now() > deadline) die(`another terraform init holds ${join(cache.host, INIT_LOCK)}; remove it if no init is running`);
    console.error('tf.mjs: waiting for another terraform init to finish with the provider cache');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
  }
  const onExit = () => lock.release();
  const onSignal = (signal) => {
    lock.release();
    process.exit(SIGNAL_EXIT_CODES[signal] ?? 1);
  };
  process.once('exit', onExit);
  for (const s of Object.keys(SIGNAL_EXIT_CODES)) process.once(s, onSignal);
  try {
    return fn();
  } finally {
    lock.release();
    process.removeListener('exit', onExit);
    for (const s of Object.keys(SIGNAL_EXIT_CODES)) process.removeListener(s, onSignal);
  }
}

/** Compares a GetCallerIdentity result with the expected account and ARN. */
export function checkIdentity(identity, expected) {
  if (!identity?.Account || !identity?.Arn) throw new WrapperError('could not read the caller identity');
  if (identity.Account !== expected.account || identity.Arn !== expected.arn) {
    throw new WrapperError(
      `refusing to run: caller is ${identity.Arn} (account ${identity.Account}); expected ${expected.arn} (account ${expected.account})`,
    );
  }
}

/**
 * `state-rm` drops a resource from Terraform state WITHOUT touching AWS. It exists for one case: the
 * vindenapp.com SES identity is created by the staging config but production sends mail through it, so
 * tearing staging down must leave it alive. Nothing else may be removed this way, and only on staging.
 */
export const STATE_RM_ALLOWED = /^module\.ses\[0\]\.aws_ses_domain_(identity|dkim|mail_from)\.main$/;
export function checkStateRm(envName, address) {
  if (envName !== 'staging') throw new WrapperError('state-rm is only allowed on staging');
  if (typeof address !== 'string' || !STATE_RM_ALLOWED.test(address)) {
    throw new WrapperError(
      `state-rm only accepts the staging SES identity resources (module.ses[0].aws_ses_domain_identity.main, ` +
        `aws_ses_domain_dkim.main, aws_ses_domain_mail_from.main); got "${address ?? ''}"`,
    );
  }
  return address;
}

export function expectedIdentity(envName, env) {
  if (env.HATCH_TF_EXPECTED_ARN) {
    const m = env.HATCH_TF_EXPECTED_ARN.match(/^arn:aws:(?:iam|sts)::(\d{12}):/);
    if (!m) throw new WrapperError('HATCH_TF_EXPECTED_ARN is not an IAM/STS ARN');
    return { account: m[1], arn: env.HATCH_TF_EXPECTED_ARN };
  }
  const e = EXPECTED_IDENTITY[envName];
  if (!e) throw new WrapperError(`no expected identity for "${envName}"; set HATCH_TF_EXPECTED_ARN`);
  return e;
}

// ── Docker plumbing ─────────────────────────────────────────────────────────

function ensureRunner() {
  const have = spawnSync('docker', ['image', 'inspect', RUNNER_IMAGE], { stdio: 'ignore' });
  if (have.error) die(`docker not available: ${have.error.message}`);
  if (have.status === 0) return;
  console.error(`tf.mjs: building ${RUNNER_IMAGE} (pinned Terraform 1.9.8 + AWS CLI 2.37.12)…`);
  const b = spawnSync('docker', ['build', '-q', '-t', RUNNER_IMAGE, '-'], {
    input: RUNNER_DOCKERFILE,
    stdio: ['pipe', 'ignore', 'inherit'],
  });
  if (b.status !== 0) die('could not build the Terraform runner image');
}

/** Docker args shared by every run: mounts, credentials, region. */
function dockerBase(workdir, { region } = {}) {
  const mode = authMode(process.env);
  const awsDir = join(homedir(), '.aws');
  const a = ['run', '--rm', '-i', '-v', `${TF_DIR}:/tf`, '-w', `/tf/${workdir}`];
  const cache = pluginCache(process.env, homedir());
  if (cache) {
    mkdirSync(cache.host, { recursive: true });
    a.push(...cache.args);
  }
  if (mode === 'profile') {
    const src = process.env.AWS_CONFIG_FILE || join(awsDir, 'config');
    if (!existsSync(src)) die(`AWS config not found at ${src}; run \`aws login --profile ${process.env.AWS_PROFILE}\` first`);
    let rendered;
    try {
      rendered = renderAwsConfig(readFileSync(src, 'utf8'), process.env.AWS_PROFILE, region || 'ap-south-1');
    } catch (e) {
      die(e.message);
    }
    const overlay = join(LOCAL_DIR, 'tf-aws');
    mkdirSync(overlay, { recursive: true });
    writeFileSync(join(overlay, 'config'), rendered);
    // Read-write: the AWS CLI refreshes the login session in ~/.aws/login/cache.
    a.push('-v', `${awsDir}:/root/.aws`, '-v', `${overlay}:/hatch-aws:ro`);
    const ignored = STATIC_CREDENTIAL_VARS.filter((k) => process.env[k]);
    if (ignored.length) console.error(`tf.mjs: profile mode, ignoring exported ${ignored.join(', ')}`);
  } else {
    if (existsSync(awsDir)) a.push('-v', `${awsDir}:/root/.aws:ro`);
    if (mode === 'static') {
      console.error('tf.mjs: static credentials (no AWS_PROFILE): they do not refresh, so a long run can fail part-way');
    }
  }
  a.push(...containerEnv(process.env, mode, region));
  return a;
}

function docker(workdir, argv, { capture = false, entry, region, extraMounts = [] } = {}) {
  ensureRunner();
  const a = dockerBase(workdir, { region });
  for (const [host, ctr] of extraMounts) a.push('-v', `${host}:${ctr}`);
  if (entry) a.push('--entrypoint', entry);
  a.push(RUNNER_IMAGE, ...argv);
  const r = spawnSync('docker', a, {
    stdio: capture ? ['inherit', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  });
  if (r.error) die(`docker not available: ${r.error.message}`);
  return r;
}

function run(workdir, argv, opts) {
  const r = argv[0] === 'init' ? withInitLock(() => docker(workdir, argv, opts), { prepare: ensureRunner }) : docker(workdir, argv, opts);
  if (r.status !== 0) process.exit(r.status ?? 1);
}

/** GetCallerIdentity through the same credential chain Terraform uses. */
function callerIdentity(region) {
  if (authMode(process.env) === 'none') die(NO_CREDENTIALS);
  const r = docker('', ['sts', 'get-caller-identity', '--output', 'json'], { capture: true, entry: 'aws', region });
  if (r.status !== 0) {
    const why = (r.stderr || '').split('\n').find((l) => /error|expired|token|login/i.test(l)) ?? '';
    die(
      `AWS authentication failed${why ? ` (${why.trim()})` : ''}. ` +
        `Sign in again with \`aws login --profile ${process.env.AWS_PROFILE ?? '<profile>'}\` and retry; nothing was run.`,
    );
  }
  try {
    return JSON.parse(r.stdout);
  } catch {
    return die('could not parse the caller identity');
  }
}

function verifyIdentity(envName, region) {
  const id = callerIdentity(region);
  try {
    checkIdentity(id, expectedIdentity(envName, process.env));
  } catch (e) {
    die(e.message);
  }
  console.error(`tf.mjs: ${envName} as ${id.Arn} (${region})`);
}

function stateBucket() {
  const r = docker('bootstrap', ['output', '-raw', 'state_bucket'], { capture: true });
  const b = (r.stdout || '').trim();
  if (r.status !== 0 || !b) die('bootstrap has not been applied here yet (run: bootstrap apply)');
  return b;
}

// ── refresh-check: long-running, read-only credential refresh test ─────────
// One `terraform plan` of a throwaway config (local backend, no resources):
// the SAME aws provider instance reads aws_caller_identity, waits N minutes
// (longer than the 15-minute credential lifetime), then reads it again. The
// generated profile logs only the TIME of each credential_process call (never
// its output), which shows whether the SDK fetched fresh credentials mid-run.
export function refreshCheckConfig(minutes) {
  const seconds = Math.round(minutes * 60);
  return `terraform {
  required_providers {
    aws      = { source = "hashicorp/aws", version = "5.100.0" }
    external = { source = "hashicorp/external", version = "2.3.4" }
  }
}

provider "aws" {}

data "external" "start" {
  program = ["bash", "-c", "printf '{\\"at\\":\\"%s\\"}' \\"$(date -u +%FT%TZ)\\""]
}

data "aws_caller_identity" "before" {
  depends_on = [data.external.start]
}

data "external" "wait" {
  program    = ["bash", "-c", "sleep ${seconds}; printf '{\\"at\\":\\"%s\\"}' \\"$(date -u +%FT%TZ)\\""]
  depends_on = [data.aws_caller_identity.before]
}

data "aws_caller_identity" "after" {
  depends_on = [data.external.wait]
}

output "started_at" { value = data.external.start.result.at }
output "before_arn" { value = data.aws_caller_identity.before.arn }
output "waited_until" { value = data.external.wait.result.at }
output "after_arn" { value = data.aws_caller_identity.after.arn }
`;
}

function refreshCheck(args) {
  let minutes = 21;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--minutes' && /^\d+(\.\d+)?$/.test(args[i + 1] ?? '')) minutes = Number(args[++i]);
    else die('usage: refresh-check [--minutes N]');
  }
  if (authMode(process.env) !== 'profile') die(`refresh-check needs profile mode. ${NO_CREDENTIALS}`);
  const region = 'ap-south-1';
  verifyIdentity('staging', region);
  const dir = join(LOCAL_DIR, 'tf-refresh-check');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'main.tf'), refreshCheckConfig(minutes));
  const log = join(dir, 'credential-process.log');
  writeFileSync(log, '');
  // Same overlay as Terraform runs, with the credential_process wrapped so each
  // call appends a timestamp (and only that) to the log.
  const src = process.env.AWS_CONFIG_FILE || join(homedir(), '.aws', 'config');
  const cfg = renderAwsConfig(readFileSync(src, 'utf8'), process.env.AWS_PROFILE, region).replace(
    /^credential_process = (.*)$/m,
    (_, cmd) => `credential_process = bash -c "date -u +%FT%TZ >> /check/credential-process.log; exec ${cmd}"`,
  );
  const overlay = join(dir, 'aws');
  mkdirSync(overlay, { recursive: true });
  writeFileSync(join(overlay, 'config'), cfg);
  const base = ['run', '--rm', '-i', '-v', `${dir}:/check`, '-w', '/check', '-v', `${join(homedir(), '.aws')}:/root/.aws`,
    '-v', `${overlay}:/hatch-aws:ro`, ...containerEnv({}, 'profile', region)];
  const cache = pluginCache(process.env, homedir());
  if (cache) {
    mkdirSync(cache.host, { recursive: true });
    base.push(...cache.args);
  }
  ensureRunner();
  console.error(`tf.mjs: refresh-check: one terraform plan lasting ~${minutes} min (read-only, local throwaway config)`);
  const opts = { stdio: 'inherit', env: { ...process.env, MSYS_NO_PATHCONV: '1' } };
  let r = withInitLock(() => spawnSync('docker', [...base, RUNNER_IMAGE, 'init', '-input=false', '-no-color'], opts), { prepare: ensureRunner });
  if (r.status !== 0) die('refresh-check: terraform init failed');
  r = spawnSync('docker', [...base, RUNNER_IMAGE, 'plan', '-input=false', '-no-color', '-lock=false'], opts);
  const calls = readFileSync(log, 'utf8').trim().split('\n').filter(Boolean);
  console.error(`tf.mjs: refresh-check: credential_process called ${calls.length} time(s): ${calls.join(', ')}`);
  process.exit(r.status ?? 1);
}

// ── CLI ─────────────────────────────────────────────────────────────────────

function envName(rest) {
  const e = rest.shift();
  if (!ENVS.includes(e)) die(`environment must be one of: ${ENVS.join(', ')}`);
  return e;
}

function main(argv) {
  const [cmd, ...rest] = argv;
  switch (cmd) {
    case 'whoami': {
      const id = callerIdentity('ap-south-1');
      console.log(JSON.stringify({ Account: id.Account, Arn: id.Arn, UserId: id.UserId }, null, 2));
      console.error(`tf.mjs: auth mode: ${authMode(process.env)}`);
      break;
    }
    case 'bootstrap': {
      const action = rest.shift();
      if (!['plan', 'apply', 'import', 'state'].includes(action)) {
        die('usage: bootstrap <plan|apply> --var budget_email=... | bootstrap import <address> <id> --var budget_email=... | bootstrap state list');
      }
      // Root-module resource address only, e.g. aws_iam_user.admin or
      // aws_guardduty_detector.main[0]. Anything else (flags such as -state-out,
      // -lock=false, module paths) is refused before Terraform runs: positional
      // values starting with "-" would otherwise reach Terraform as flags.
      const ADDRESS = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*(\[[0-9]+\])?$/;
      const isValue = (v) => typeof v === 'string' && v.length > 0 && !v.startsWith('-');

      if (action === 'state') {
        // Read-only inspection of the LOCAL bootstrap state. Only `list` (no
        // arguments) and `show <address>` are allowed; rm/mv/push/replace are not.
        const [sub, addr, ...extra] = rest;
        if (sub === 'list' && addr === undefined) {
          run('bootstrap', ['init', '-input=false']);
          run('bootstrap', ['state', 'list']);
        } else if (sub === 'show' && ADDRESS.test(addr ?? '') && extra.length === 0) {
          run('bootstrap', ['init', '-input=false']);
          run('bootstrap', ['state', 'show', addr]);
        } else {
          die('usage: bootstrap state list | bootstrap state show <resource address>');
        }
        break;
      }

      // import takes exactly two positional arguments before the --var flags.
      const positional = action === 'import' ? rest.splice(0, 2) : [];
      if (action === 'import') {
        const [addr, id] = positional;
        if (!ADDRESS.test(addr ?? '') || !isValue(id)) {
          die('usage: bootstrap import <resource address> <id> --var budget_email=...  (no flags as address or id)');
        }
      }
      // Only `--var name=value` pairs are accepted; anything else is an error
      // rather than being silently dropped.
      const vars = [];
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--var' && /^[a-z_][a-z0-9_]*=/.test(rest[i + 1] ?? '')) vars.push('-var', rest[++i]);
        else die(`unexpected argument "${rest[i]}" (only --var name=value is accepted after bootstrap ${action})`);
      }
      run('bootstrap', ['init', '-input=false']);
      // apply is never auto-approved: Terraform prints the plan and waits for "yes".
      run('bootstrap', [action, '-input=false', ...vars, ...positional]);
      break;
    }
    case 'init': {
      const e = envName(rest);
      verifyIdentity(e, ENV_REGION[e]);
      run(`environments/${e}`, [
        'init', '-input=false', '-reconfigure',
        `-backend-config=bucket=${stateBucket()}`,
        `-backend-config=dynamodb_table=${LOCK_TABLE}`,
        `-backend-config=encrypt=true`,
      ], { region: ENV_REGION[e] });
      break;
    }
    case 'plan':
    case 'apply':
    case 'output': {
      const e = envName(rest);
      verifyIdentity(e, ENV_REGION[e]);
      run(`environments/${e}`, [cmd, ...(cmd === 'output' ? [] : ['-input=false']), ...rest], { region: ENV_REGION[e] });
      break;
    }
    case 'state-list': {
      const e = envName(rest);
      if (rest.length) die('usage: state-list <env>');
      verifyIdentity(e, ENV_REGION[e]);
      run(`environments/${e}`, ['state', 'list'], { region: ENV_REGION[e] });
      break;
    }
    case 'state-rm': {
      const e = envName(rest);
      const address = rest.shift();
      if (rest.length) die('usage: state-rm staging <address> (exactly one address)');
      try {
        checkStateRm(e, address);
      } catch (err) {
        die(err.message);
      }
      verifyIdentity(e, ENV_REGION[e]);
      run(`environments/${e}`, ['state', 'rm', address], { region: ENV_REGION[e] });
      break;
    }
    case 'refresh-check':
      refreshCheck(rest);
      break;
    default:
      die('commands: whoami | bootstrap <plan|apply|import|state> | init <env> | plan <env> | apply <env> | output <env> | state-list <env> | state-rm staging <address> | refresh-check');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2));
}
