#!/usr/bin/env node
/**
 * Stop or start a deployed environment to cut idle cost.
 *
 *   node scripts/aws/hibernate.mjs staging stop      # tasks -> 0, RDS stopped, alarm actions muted
 *   node scripts/aws/hibernate.mjs staging start     # RDS up, tasks and autoscaling restored
 *   node scripts/aws/hibernate.mjs staging status
 *   node scripts/aws/hibernate.mjs production stop --yes-production   # refused without the flag
 *
 * What it does NOT stop: the ALB, NAT gateway and ElastiCache nodes keep
 * billing (they cannot be paused). For a deeper idle floor destroy them with
 * Terraform (see docs/deployment/aws.md "Cost"). RDS restarts itself after 7
 * stopped days — re-run `stop` weekly if you stay hibernated that long.
 *
 * Needs the AWS CLI and credentials (AWS_PROFILE / AWS_* variables). Nothing
 * secret is read or printed. Prior autoscaling bounds are saved to
 * .local/hibernate-<env>.json so `start` restores exactly what was running.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const [envName, action, ...flags] = process.argv.slice(2);
const REGION = process.env.AWS_REGION || 'ap-south-1';
const CLUSTER = process.env.ECS_CLUSTER || 'hatch';
const SERVICES = ['hatch-api', 'hatch-worker', 'hatch-ai'];
const SCALABLE = new Set(['hatch-api', 'hatch-worker']); // the ai service has no autoscaling target
const STATE = join(ROOT, '.local', `hibernate-${envName}.json`);

function die(msg) {
  console.error(`hibernate.mjs: ${msg}`);
  process.exit(1);
}

if (!['staging', 'production'].includes(envName) || !['stop', 'start', 'status'].includes(action)) {
  die('usage: hibernate.mjs <staging|production> <stop|start|status> [--yes-production]');
}
if (envName === 'production' && action !== 'status' && !flags.includes('--yes-production')) {
  die('refusing to touch production without --yes-production');
}

const DB_ID = `hatch-${envName}`;

function aws(args, { json = true, allowFail = false } = {}) {
  const r = spawnSync('aws', [...args, '--region', REGION, ...(json ? ['--output', 'json'] : [])], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (r.error) die(`could not run the AWS CLI: ${r.error.message}`);
  if (r.status !== 0) {
    if (allowFail) return null;
    die(`aws ${args.slice(0, 3).join(' ')} failed:\n${(r.stderr || '').trim()}`);
  }
  return json && r.stdout.trim() ? JSON.parse(r.stdout) : r.stdout;
}

const resourceId = (svc) => `service/${CLUSTER}/${svc}`;

function describeServices() {
  const out = aws(['ecs', 'describe-services', '--cluster', CLUSTER, '--services', ...SERVICES]);
  return out.services.map((s) => ({ name: s.serviceName, desired: s.desiredCount, running: s.runningCount, status: s.status }));
}

function dbStatus() {
  const out = aws(['rds', 'describe-db-instances', '--db-instance-identifier', DB_ID]);
  return out.DBInstances[0].DBInstanceStatus;
}

function alarmNames() {
  const out = aws(['cloudwatch', 'describe-alarms', '--alarm-name-prefix', `hatch-${envName}-`, '--alarm-types', 'MetricAlarm']);
  return out.MetricAlarms.map((a) => a.AlarmName);
}

function setAlarmActions(enable) {
  const names = alarmNames();
  for (let i = 0; i < names.length; i += 90) {
    const chunk = names.slice(i, i + 90);
    aws(['cloudwatch', enable ? 'enable-alarm-actions' : 'disable-alarm-actions', '--alarm-names', ...chunk], { json: false });
  }
  console.log(`  alarm actions ${enable ? 'enabled' : 'muted'} (${names.length} alarms)`);
}

function status() {
  console.log(`environment: ${envName}  cluster: ${CLUSTER}  region: ${REGION}`);
  for (const s of describeServices()) console.log(`  ecs  ${s.name.padEnd(14)} desired=${s.desired} running=${s.running} (${s.status})`);
  console.log(`  rds  ${DB_ID.padEnd(14)} ${dbStatus()}`);
  console.log(existsSync(STATE) ? `  saved bounds: ${STATE}` : '  saved bounds: none');
}

function stop() {
  console.log(`hibernating ${envName}…`);
  const saved = { savedAt: new Date().toISOString(), services: {} };
  const have = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : null;
  const current = describeServices();

  for (const svc of SERVICES) {
    const cur = current.find((s) => s.name === svc);
    if (!cur) die(`service ${svc} not found in cluster ${CLUSTER} (is ${envName} deployed?)`);
    let min = null;
    let max = null;
    if (SCALABLE.has(svc)) {
      const t = aws(['application-autoscaling', 'describe-scalable-targets', '--service-namespace', 'ecs', '--resource-ids', resourceId(svc)]);
      const target = t.ScalableTargets[0];
      if (target) {
        min = target.MinCapacity;
        max = target.MaxCapacity;
      }
    }
    // Keep the bounds from the first stop if we are already hibernated (min is 0 now).
    const prev = have?.services?.[svc];
    saved.services[svc] = prev && cur.desired === 0 ? prev : { desired: cur.desired, min, max };
  }
  mkdirSync(dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify(saved, null, 2));
  console.log(`  saved current bounds to ${STATE}`);

  for (const svc of SERVICES) {
    if (SCALABLE.has(svc) && saved.services[svc].max != null) {
      aws(['application-autoscaling', 'register-scalable-target', '--service-namespace', 'ecs', '--resource-id', resourceId(svc),
        '--scalable-dimension', 'ecs:service:DesiredCount', '--min-capacity', '0', '--max-capacity', String(Math.max(saved.services[svc].max, 1))], { json: false });
    }
    aws(['ecs', 'update-service', '--cluster', CLUSTER, '--service', svc, '--desired-count', '0'], { json: false });
    console.log(`  ${svc}: desired -> 0`);
  }

  setAlarmActions(false);

  const st = dbStatus();
  if (st === 'available') {
    aws(['rds', 'stop-db-instance', '--db-instance-identifier', DB_ID], { json: false });
    console.log(`  rds ${DB_ID}: stopping (restarts itself after 7 days)`);
  } else {
    console.log(`  rds ${DB_ID}: status is "${st}", not stopping`);
  }
  console.log('done. ALB, NAT and ElastiCache are still billing; destroy them via Terraform for a lower floor.');
}

function start() {
  if (!existsSync(STATE)) die(`no saved state at ${STATE}; start the services by hand or run terraform apply`);
  const saved = JSON.parse(readFileSync(STATE, 'utf8'));
  console.log(`starting ${envName}…`);

  const st = dbStatus();
  if (st === 'stopped') {
    aws(['rds', 'start-db-instance', '--db-instance-identifier', DB_ID], { json: false });
    console.log(`  rds ${DB_ID}: starting`);
  }
  if (st !== 'available') {
    console.log('  waiting for the database to become available (this takes a few minutes)…');
    const w = spawnSync('aws', ['rds', 'wait', 'db-instance-available', '--db-instance-identifier', DB_ID, '--region', REGION], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    if (w.status !== 0) die('database did not become available');
  }

  for (const svc of SERVICES) {
    const s = saved.services[svc];
    if (!s) continue;
    if (SCALABLE.has(svc) && s.min != null) {
      aws(['application-autoscaling', 'register-scalable-target', '--service-namespace', 'ecs', '--resource-id', resourceId(svc),
        '--scalable-dimension', 'ecs:service:DesiredCount', '--min-capacity', String(s.min), '--max-capacity', String(s.max)], { json: false });
    }
    const desired = Math.max(s.desired || 0, s.min || 0, 1);
    aws(['ecs', 'update-service', '--cluster', CLUSTER, '--service', svc, '--desired-count', String(desired)], { json: false });
    console.log(`  ${svc}: desired -> ${desired}`);
  }

  setAlarmActions(true);
  console.log('done. Tasks take a minute or two to pass health checks; run `status` to watch.');
}

({ status, stop, start })[action]();
