#!/usr/bin/env node
/**
 * Terraform wrapper for the AWS deployment. Runs hashicorp/terraform in Docker
 * so no local install is needed; AWS credentials come from your own
 * environment (AWS_* variables, AWS_PROFILE with ~/.aws mounted read-only).
 * Secrets are never written to disk or printed by this script.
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
 *
 * Environment variables for <env> runs: TF_VAR_alarm_email,
 * TF_VAR_acm_certificate_arn, TF_VAR_ses_domain, ... (any TF_VAR_*).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TF_DIR = join(ROOT, 'infra', 'terraform');
const IMAGE = 'hashicorp/terraform:1.9';
const LOCK_TABLE = 'hatch-terraform-locks';
// Pinned by tag AND digest (immutable). 2.37.12 matches the operator's
// installed CLI; the digest is the multi-arch index for that tag. To upgrade:
//   docker buildx imagetools inspect public.ecr.aws/aws-cli/aws-cli:<version>
const AWS_CLI_IMAGE =
  'public.ecr.aws/aws-cli/aws-cli:2.37.12@sha256:ce44b800602264c12298bbf3399055a4cefdb9ed4a098abe564afe26e7071bce';
const ENVS = ['staging', 'production'];

const [cmd, ...rest] = process.argv.slice(2);

function die(msg) {
  console.error(`tf.mjs: ${msg}`);
  process.exit(1);
}

function docker(workdir, argv, { capture = false, image = IMAGE, entry } = {}) {
  const awsDir = join(homedir(), '.aws');
  const a = ['run', '--rm', '-i', '-v', `${TF_DIR}:/tf`, '-w', `/tf/${workdir}`];
  if (existsSync(awsDir)) a.push('-v', `${awsDir}:/root/.aws:ro`);
  for (const k of Object.keys(process.env)) {
    if (/^(AWS_|TF_VAR_|TF_LOG)/.test(k)) a.push('-e', k); // value is inherited, not echoed
  }
  if (entry) a.push('--entrypoint', entry);
  a.push(image, ...argv);
  const r = spawnSync('docker', a, {
    stdio: capture ? ['inherit', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  });
  if (r.error) die(`docker not available: ${r.error.message}`);
  return r;
}

function run(workdir, argv) {
  const r = docker(workdir, argv);
  if (r.status !== 0) process.exit(r.status ?? 1);
}

function envName() {
  const e = rest.shift();
  if (!ENVS.includes(e)) die(`environment must be one of: ${ENVS.join(', ')}`);
  return e;
}

function stateBucket() {
  const r = docker('bootstrap', ['output', '-raw', 'state_bucket'], { capture: true });
  const b = (r.stdout || '').trim();
  if (r.status !== 0 || !b) die('bootstrap has not been applied here yet (run: bootstrap apply)');
  return b;
}

switch (cmd) {
  case 'whoami': {
    const r = docker('', ['sts', 'get-caller-identity', '--output', 'json'], { image: AWS_CLI_IMAGE });
    process.exit(r.status ?? 1);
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
    const e = envName();
    run(`environments/${e}`, [
      'init', '-input=false', '-reconfigure',
      `-backend-config=bucket=${stateBucket()}`,
      `-backend-config=dynamodb_table=${LOCK_TABLE}`,
      `-backend-config=encrypt=true`,
    ]);
    break;
  }
  case 'plan':
  case 'apply':
  case 'output': {
    const e = envName();
    run(`environments/${e}`, [cmd, ...(cmd === 'output' ? [] : ['-input=false']), ...rest]);
    break;
  }
  default:
    die('commands: whoami | bootstrap <plan|apply|import|state> | init <env> | plan <env> | apply <env> | output <env>');
}
