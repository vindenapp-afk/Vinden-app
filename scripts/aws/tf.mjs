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
    const r = docker('', ['sts', 'get-caller-identity', '--output', 'json'], { image: 'public.ecr.aws/aws-cli/aws-cli:latest' });
    process.exit(r.status ?? 1);
    break;
  }
  case 'bootstrap': {
    const action = rest.shift();
    if (!['plan', 'apply'].includes(action)) die('usage: bootstrap <plan|apply> --var budget_email=...');
    run('bootstrap', ['init', '-input=false']);
    const vars = [];
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--var' && rest[i + 1]) vars.push('-var', rest[++i]);
    }
    run('bootstrap', [action, '-input=false', ...vars]);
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
    die('commands: whoami | bootstrap <plan|apply> | init <env> | plan <env> | apply <env> | output <env>');
}
