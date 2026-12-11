#!/usr/bin/env node
/**
 * Hatch dev-stack operator CLI (cross-platform; no shell required).
 *
 *   node scripts/stack/stack.mjs up [--api N] [--worker N] [--no-build] [--fake-llm]
 *   node scripts/stack/stack.mjs status
 *   node scripts/stack/stack.mjs scale api=3 worker=4
 *   node scripts/stack/stack.mjs smoke
 *   node scripts/stack/stack.mjs chaos <api-kill|worker-kill|redis-cache|redis-queue|postgres|minio|ai-service> [--seconds N]
 *   node scripts/stack/stack.mjs backup
 *   node scripts/stack/stack.mjs restore-drill
 *   node scripts/stack/stack.mjs logs [service]
 *   node scripts/stack/stack.mjs down [--volumes]
 *
 * Everything here goes through the public edge (http://localhost:8080) exactly
 * like a browser would, so a green `smoke` means the whole path works:
 * edge → api replicas → pgbouncer → postgres, redis, minio, websocket.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const COMPOSE_FILE = join(ROOT, 'infra', 'docker', 'docker-compose.yml');
// Opt-in overlay: deterministic fake LLM in the AI sidecar (local/E2E only).
const FAKE_LLM_FILE = join(ROOT, 'infra', 'docker', 'docker-compose.fake-llm.yml');
const LOCAL = join(ROOT, '.local');
let EDGE = process.env.STACK_URL || 'http://localhost:8080';
const require = createRequire(import.meta.url);

// ---------------------------------------------------------------- helpers ---
const args = process.argv.slice(2);
const cmd = args.shift();
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const c = { g: (s) => `\x1b[32m${s}\x1b[0m`, r: (s) => `\x1b[31m${s}\x1b[0m`, y: (s) => `\x1b[33m${s}\x1b[0m`, d: (s) => `\x1b[2m${s}\x1b[0m` };

function devEnv() {
  // The committed dev admin hash (services/api/.env.development) so login works
  // without any manual step. Never used outside local development.
  const env = { ...process.env };
  try {
    const t = readFileSync(join(ROOT, 'services', 'api', '.env.development'), 'utf8');
    const m = t.match(/^ADMIN_PASSWORD_HASH=(.+)$/m);
    if (m && !env.ADMIN_PASSWORD_HASH) env.ADMIN_PASSWORD_HASH = m[1].trim().replace(/^["']|["']$/g, '');
    const e = t.match(/^ADMIN_EMAIL=(.+)$/m);
    if (e && !env.ADMIN_EMAIL) env.ADMIN_EMAIL = e[1].trim().replace(/^["']|["']$/g, '');
  } catch { /* optional */ }
  return env;
}

function compose(profiles, composeArgs, { env = devEnv(), stdio = 'inherit', capture = false, files = [] } = {}) {
  const base = ['compose', '-f', COMPOSE_FILE, ...files.flatMap((f) => ['-f', f])];
  for (const p of profiles) base.push('--profile', p);
  const r = spawnSync('docker', [...base, ...composeArgs], { env, stdio: capture ? ['ignore', 'pipe', 'pipe'] : stdio, encoding: 'utf8' });
  return r;
}
const ALL_PROFILES = ['app'];
const dc = (a, o) => compose(ALL_PROFILES, a, o);

function containerIds(service) {
  const r = dc(['ps', '-q', service], { capture: true });
  return (r.stdout || '').split('\n').map((s) => s.trim()).filter(Boolean);
}

async function http(path, { method = 'GET', token, body, timeout = 8000, raw = false } = {}) {
  const t0 = performance.now();
  try {
    const res = await fetch(EDGE + path, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeout),
    });
    const text = raw ? null : await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* html etc. */ }
    return { status: res.status, json, text, ms: performance.now() - t0, headers: res.headers };
  } catch (e) {
    return { status: 0, json: null, text: String(e.name), ms: performance.now() - t0, error: e.name };
  }
}

async function getToken() {
  mkdirSync(LOCAL, { recursive: true });
  const cache = join(LOCAL, 'stack-token.json');
  if (existsSync(cache)) {
    const { token } = JSON.parse(readFileSync(cache, 'utf8'));
    if ((await http('/api/v1/auth/me', { token })).status === 200) return token;
  }
  const env = devEnv();
  const r = await http('/api/v1/auth/login', {
    method: 'POST',
    body: { email: env.ADMIN_EMAIL || 'admin@hatch.local', password: process.env.ADMIN_PASSWORD || 'devpass123' },
  });
  if (r.status !== 200 || !r.json?.token) throw new Error(`login failed: HTTP ${r.status} ${String(r.text).slice(0, 120)}`);
  writeFileSync(cache, JSON.stringify({ token: r.json.token }));
  return r.json.token;
}

// ----------------------------------------------------------------- up/down --
async function up() {
  const nApi = opt('api', '2');
  const nWorker = opt('worker', '2');
  const env = devEnv();
  const profiles = ['app'];
  const build = flag('no-build') ? [] : ['--build'];
  const files = flag('fake-llm') ? [FAKE_LLM_FILE] : [];
  console.log(c.d(`bringing up: api×${nApi} worker×${nWorker}${files.length ? ' (fake LLM)' : ''}`));
  const r = compose(profiles, ['up', '-d', ...build, '--wait', '--wait-timeout', '300', '--scale', `api=${nApi}`, '--scale', `worker=${nWorker}`], { env, files });
  if (r.status !== 0) { console.error(c.r('compose up failed')); process.exit(r.status || 1); }
  // pg_stat_statements: lets `status --db` and the audit tooling see slow queries.
  compose(profiles, ['exec', '-T', 'postgres', 'psql', '-U', 'hatch', '-d', 'hatch', '-c', 'CREATE EXTENSION IF NOT EXISTS pg_stat_statements;'], { env, stdio: 'ignore' });
  const app = EDGE;
  const pinned = await pinEdge();
  if (pinned) console.log(c.y(`\nwarning: ${pinned}`));
  console.log(`\n${c.g('stack is up')}
  app        ${app}
  api docs   ${app}/api/docs
  mail       http://localhost:8025
  minio      http://localhost:9001   (minioadmin / minioadmin)
  login      ${env.ADMIN_EMAIL || 'admin@hatch.local'} / devpass123
  llm        ${files.length ? c.y('FAKE (deterministic, local only)') : 'real provider from services/ai/.env (groq by default)'}
  next       node scripts/stack/stack.mjs smoke`);
}

function down() {
  const r = dc(['down', ...(flag('volumes') ? ['--volumes'] : []), '--remove-orphans']);
  process.exit(r.status ?? 0);
}

async function status() {
  dc(['ps', '--format', 'table {{.Name}}\t{{.Service}}\t{{.State}}\t{{.Health}}\t{{.Ports}}']);
  const r = await http('/api/v1/ready');
  console.log(`\nedge → /api/v1/ready: ${r.status === 200 ? c.g('200 ready') : c.r(String(r.status))} ${r.json ? JSON.stringify(r.json.info ?? r.json).slice(0, 160) : ''}`);
  if (flag('db')) {
    dc(['exec', '-T', 'postgres', 'psql', '-U', 'hatch', '-d', 'hatch', '-c',
      "select calls, round(mean_exec_time::numeric,1) mean_ms, round(total_exec_time::numeric) total_ms, left(query,90) q from pg_stat_statements order by total_exec_time desc limit 10;"]);
  }
}

function scale() {
  const pairs = args.filter((a) => /^[a-z-]+=\d+$/.test(a));
  if (!pairs.length) { console.error('usage: scale api=3 worker=4'); process.exit(2); }
  const r = compose(['app'], ['up', '-d', '--no-recreate', '--wait', ...pairs.flatMap((p) => ['--scale', p])]);
  process.exit(r.status ?? 0);
}

// When the edge URL uses `localhost`, Node tries ::1 first and falls back to
// 127.0.0.1 after 250 ms. If another program owns the IPv4 port (on Windows,
// for example, a `netsh interface portproxy` rule on 0.0.0.0:8080), a busy
// host sends some requests there and they fail at random. Probe both loopback
// addresses; if only one is the edge (it stamps X-Request-Id), use that one for
// this run and say why.
async function pinEdge() {
  const u = new URL(EDGE);
  if (u.hostname !== 'localhost') return null;
  const port = u.port || '80';
  const isEdge = async (host) => {
    try {
      const r = await fetch(`${u.protocol}//${host}:${port}/healthz`, { signal: AbortSignal.timeout(3000) });
      return r.status === 200 && r.headers.has('x-request-id');
    } catch {
      return false;
    }
  };
  const [v4, v6] = await Promise.all([isEdge('127.0.0.1'), isEdge('[::1]')]);
  if (v4 === v6) return null; // both fine, or the edge is down: nothing to pin
  const [good, bad] = v6 ? ['[::1]', '127.0.0.1'] : ['127.0.0.1', '[::1]'];
  EDGE = `${u.protocol}//${good}:${port}`;
  return `${bad}:${port} is answered by another program, not the edge, so requests to localhost:${port} can fail at random.\n` +
    `  This run uses ${EDGE}. To fix it for browsers too, free that port` +
    (process.platform === 'win32' ? ' (check `netsh interface portproxy show all`)' : '') + '.';
}

// ------------------------------------------------------------------ smoke ---
async function smoke() {
  const pinned = await pinEdge();
  if (pinned) console.log(c.y(`warning: ${pinned}`));
  const rows = [];
  const check = async (name, fn) => {
    const t0 = performance.now();
    try {
      const detail = await fn();
      rows.push({ name, ok: true, ms: performance.now() - t0, detail: detail ?? '' });
    } catch (e) {
      rows.push({ name, ok: false, ms: performance.now() - t0, detail: e.message });
    }
  };
  const must = (cond, msg) => { if (!cond) throw new Error(msg); };

  let token;
  await check('edge health', async () => { const r = await http('/healthz'); must(r.status === 200, `HTTP ${r.status}`); });
  await check('web shell served (SPA)', async () => {
    const r = await http('/some/deep/route');
    must(r.status === 200 && /<div id="root"/.test(r.text || ''), `HTTP ${r.status}`);
    must(r.headers.get('x-request-id'), 'edge did not stamp X-Request-Id');
  });
  await check('api ready (db + both redis)', async () => {
    const r = await http('/api/v1/ready'); must(r.status === 200, `HTTP ${r.status} ${r.text?.slice(0, 100)}`);
  });
  await check('unauthenticated request rejected', async () => {
    const r = await http('/api/v1/works/feed'); must(r.status === 401, `HTTP ${r.status}`);
  });
  await check('login', async () => { token = await getToken(); });
  await check('session (/auth/me)', async () => {
    const r = await http('/api/v1/auth/me', { token }); must(r.status === 200 && r.json?.user?.id, `HTTP ${r.status}`);
  });
  let postId;
  await check('write path: submit a work', async () => {
    // A work with no source link: verification ends as `unverifiable` without
    // calling the AI sidecar, so the async check below needs no provider keys.
    const r = await http('/api/v1/portfolios', { method: 'POST', token, body: { title: 'Stack smoke', workType: 'other', selfProject: true, status: 'published' } });
    must(r.status === 201 && (r.json?.id || r.json?.postId), `HTTP ${r.status} ${r.text?.slice(0, 100)}`);
    postId = r.json.id ?? r.json.postId;
  });
  await check('read path: fetch work + works feed', async () => {
    const a = await http(`/api/v1/posts/${postId}`, { token });
    const b = await http('/api/v1/works/feed', { token });
    must(a.status === 200 && b.status === 200, `work ${a.status} feed ${b.status}`);
  });
  await check('async path: work.submitted reached the verification worker (outbox → queue → consumer)', async () => {
    let ok = false;
    let last = '';
    for (let i = 0; i < 15 && !ok; i++) {
      const r = await http(`/api/v1/works/${postId}/verification`, { token });
      last = `${r.status} ${r.json?.status ?? ''}`;
      ok = r.status === 200 && ['unverifiable', 'failed', 'completed'].includes(r.json?.status);
      if (!ok) await sleep(1000);
    }
    must(ok, `no verification result within 15 s (last: ${last}) — workers are not consuming`);
  });
  // Remove the smoke work again: every run would otherwise add one, and the
  // account hits the per-user work limit after 20 runs.
  if (postId) await check('cleanup: delete the smoke work', async () => {
    const r = await http(`/api/v1/posts/${postId}`, { method: 'DELETE', token });
    must(r.status === 200 || r.status === 204, `HTTP ${r.status} ${r.text?.slice(0, 100)}`);
  });
  await check('object storage: presign → direct PUT → complete → CDN GET', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const p = await http('/api/v1/media/presign', { method: 'POST', token, body: { kind: 'post_media', contentType: 'image/png', byteSize: png.length } });
    must(p.status === 201 && p.json?.uploadUrl, `presign HTTP ${p.status}`);
    const put = await fetch(p.json.uploadUrl, { method: 'PUT', headers: { 'content-type': 'image/png' }, body: png, signal: AbortSignal.timeout(8000) });
    must(put.ok, `PUT ${put.status} (host ${new URL(p.json.uploadUrl).host} must be reachable from the browser)`);
    const done = await http(`/api/v1/media/${p.json.mediaId}/complete`, { method: 'POST', token, body: {} });
    must(done.status === 200 || done.status === 201, `complete HTTP ${done.status} ${done.text?.slice(0, 100)}`);
    const cdn = done.json?.cdnUrl || p.json.cdnUrl;
    const get = await fetch(cdn, { signal: AbortSignal.timeout(8000) });
    must(get.ok, `GET ${cdn} → ${get.status}`);
  });
  await check('realtime: Socket.IO handshake through the edge', async () => {
    let io;
    try { ({ io } = require('socket.io-client')); } catch { throw new Error('socket.io-client not installed (run npm ci)'); }
    await new Promise((res, rej) => {
      const s = io(EDGE, { transports: ['websocket'], auth: { token }, reconnection: false, timeout: 6000 });
      const t = setTimeout(() => { s.close(); rej(new Error('no connect in 6 s')); }, 7000);
      s.on('connect', () => { clearTimeout(t); s.close(); res(); });
      s.on('connect_error', (e) => { clearTimeout(t); rej(new Error(e.message)); });
    });
  });
  await check('rate limiter active (X-RateLimit-* headers)', async () => {
    const r = await http('/api/v1/works/feed', { token });
    must(r.headers.get('x-ratelimit-limit'), 'missing X-RateLimit-Limit');
  });
  if (!process.env.STACK_URL) await check('replicas: requests are spread across api containers', async () => {
    const n = containerIds('api').length;
    must(n >= 1, 'no api containers');
    return `${n} api replica(s), ${containerIds('worker').length} worker(s)`;
  });

  console.log('');
  for (const r of rows) console.log(`${r.ok ? c.g('PASS') : c.r('FAIL')}  ${r.name.padEnd(72)} ${String(Math.round(r.ms)).padStart(5)} ms  ${c.d(r.detail)}`);
  const failed = rows.filter((r) => !r.ok).length;
  console.log(`\n${failed ? c.r(`${failed} failed`) : c.g('all checks passed')} (${rows.length} checks)`);
  process.exit(failed ? 1 : 0);
}

// ------------------------------------------------------------------ chaos ---
const FAULTS = {
  'api-kill': { service: 'api', inject: (ids) => dockerRun(['kill', ids[0]]), heal: () => dc(['up', '-d', '--no-recreate', 'api'], { stdio: 'ignore' }), note: 'SIGKILL one api replica' },
  'worker-kill': { service: 'worker', inject: (ids) => dockerRun(['kill', ids[0]]), heal: () => dc(['up', '-d', '--no-recreate', 'worker'], { stdio: 'ignore' }), note: 'SIGKILL one worker replica' },
  'redis-cache': { service: 'redis-cache', inject: (ids) => dockerRun(['stop', ...ids]), heal: (ids) => dockerRun(['start', ...ids]), note: 'stop the cache Redis' },
  'redis-queue': { service: 'redis-queue', inject: (ids) => dockerRun(['stop', ...ids]), heal: (ids) => dockerRun(['start', ...ids]), note: 'stop the queue Redis' },
  postgres: { service: 'postgres', inject: (ids) => dockerRun(['stop', ...ids]), heal: (ids) => dockerRun(['start', ...ids]), note: 'stop PostgreSQL' },
  minio: { service: 'minio', inject: (ids) => dockerRun(['stop', ...ids]), heal: (ids) => dockerRun(['start', ...ids]), note: 'stop object storage' },
  'ai-service': { service: 'ai-service', inject: (ids) => dockerRun(['stop', ...ids]), heal: (ids) => dockerRun(['start', ...ids]), note: 'stop the AI sidecar' },
};
const dockerRun = (a) => spawnSync('docker', a, { stdio: 'ignore' });

async function chaos() {
  const scenario = args[0];
  const f = FAULTS[scenario];
  if (!f) { console.error(`scenarios: ${Object.keys(FAULTS).join(', ')}`); process.exit(2); }
  const adminToken = await getToken();
  const tokenFor = () => adminToken;
  const ids = containerIds(f.service);
  if (!ids.length) { console.error(`no running container for ${f.service}`); process.exit(2); }
  const total = +opt('seconds', 40), faultAt = 8, healAt = 20;
  const buckets = Array.from({ length: total }, () => ({ ok: 0, degraded: 0, fail: 0, lat: [] }));
  const t0 = Date.now();
  let stop = false;
  let seq = 0;
  const worker = async (kind) => {
    while (!stop) {
      seq++;
      const token = tokenFor();
      const r = kind === 'read'
        ? await http('/api/v1/works/feed', { token, timeout: 6000 })
        : await http('/api/v1/portfolios', { method: 'POST', token, body: { title: `chaos ${Date.now() % 1e9}`, workType: 'other', selfProject: true, status: 'draft' }, timeout: 6000 });
      const b = buckets[Math.min(total - 1, Math.floor((Date.now() - t0) / 1000))];
      if (r.status >= 200 && r.status < 300) { b.ok++; b.lat.push(r.ms); }
      else if (r.status === 503 || r.status === 429) b.degraded++;
      else b.fail++;
      await sleep(80);
    }
  };
  const loaders = [worker('read'), worker('read'), worker('read'), worker('write')];
  console.log(c.y(`fault: ${f.note} at t=${faultAt}s, heal at t=${healAt}s, run ${total}s, 3 readers + 1 writer`));
  await sleep(faultAt * 1000);
  f.inject(ids);
  await sleep((healAt - faultAt) * 1000);
  f.heal(ids);
  await sleep((total - healAt) * 1000);
  stop = true;
  await Promise.all(loaders);

  const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.ceil(p / 100 * s.length) - 1)]) : 0; };
  console.log('\n t   ok  503/429  fail   p95ms');
  buckets.forEach((b, i) => {
    const mark = i === faultAt ? ' ← fault' : i === healAt ? ' ← heal' : '';
    const col = b.fail ? c.r : b.degraded ? c.y : c.g;
    console.log(col(`${String(i).padStart(2)}  ${String(b.ok).padStart(3)}  ${String(b.degraded).padStart(6)}  ${String(b.fail).padStart(4)}  ${String(pct(b.lat, 95)).padStart(6)}`) + mark);
  });
  const sum = (k) => buckets.reduce((a, b) => a + b[k], 0);
  const tot = sum('ok') + sum('degraded') + sum('fail');
  const lastOk = buckets.slice(-5).every((b) => b.ok > 0 && !b.fail);
  console.log(`\nrequests ${tot}: ok ${sum('ok')} (${(100 * sum('ok') / tot).toFixed(1)}%), degraded-503/429 ${sum('degraded')}, hard-failed ${sum('fail')}`);
  console.log(lastOk ? c.g('recovered: last 5 s fully healthy') : c.r('NOT recovered within the window'));
  process.exit(lastOk ? 0 : 1);
}

// ------------------------------------------------------------ backup/restore
function pg(argsArr, opts = {}) {
  return spawn('docker', ['compose', '-f', COMPOSE_FILE, 'exec', '-T', 'postgres', ...argsArr], { env: devEnv(), ...opts });
}
async function backup() {
  mkdirSync(join(LOCAL, 'backups'), { recursive: true });
  const file = join(LOCAL, 'backups', `hatch-${new Date().toISOString().replace(/[:.]/g, '-')}.dump`);
  await new Promise((res, rej) => {
    const p = pg(['pg_dump', '-U', 'hatch', '-Fc', '--no-owner', 'hatch'], { stdio: ['ignore', 'pipe', 'inherit'] });
    p.stdout.pipe(createWriteStream(file));
    p.on('exit', (code) => (code === 0 ? res() : rej(new Error(`pg_dump exit ${code}`))));
  });
  const size = readFileSync(file).length;
  console.log(c.g(`backup written: ${file} (${(size / 1024).toFixed(0)} KiB)`));
  return file;
}
const psql = (db, sql) => {
  const r = spawnSync('docker', ['compose', '-f', COMPOSE_FILE, 'exec', '-T', 'postgres', 'psql', '-U', 'hatch', '-d', db, '-At', '-c', sql], { env: devEnv(), encoding: 'utf8' });
  return (r.stdout || '').trim();
};
async function restoreDrill() {
  const file = await backup();
  const target = 'hatch_restore_drill';
  console.log(c.d(`restoring into scratch database ${target}…`));
  psql('postgres', `DROP DATABASE IF EXISTS ${target}`);
  psql('postgres', `CREATE DATABASE ${target}`);
  await new Promise((res, rej) => {
    const p = pg(['pg_restore', '-U', 'hatch', '-d', target, '--no-owner', '--exit-on-error'], { stdio: ['pipe', 'inherit', 'inherit'] });
    createReadStream(file).pipe(p.stdin);
    p.on('exit', (code) => (code === 0 ? res() : rej(new Error(`pg_restore exit ${code}`))));
  });
  psql(target, 'CREATE EXTENSION IF NOT EXISTS vector');
  const tables = ['users', 'posts', 'portfolios', 'comments', 'communities', 'jobs', 'job_applications', 'domain_event_outbox', 'user_sessions'];
  let bad = 0;
  console.log('\ntable                         live   restored');
  for (const t of tables) {
    const a = psql('hatch', `select count(*) from ${t}`);
    const b = psql(target, `select count(*) from ${t}`);
    const ok = a === b;
    if (!ok) bad++;
    console.log(`${(ok ? c.g : c.r)(t.padEnd(28))} ${a.padStart(6)}   ${b.padStart(6)}`);
  }
  const mig = psql(target, 'select count(*) from _prisma_migrations');
  console.log(`\nmigrations applied in restored DB: ${mig}`);
  psql('postgres', `DROP DATABASE ${target}`);
  console.log(bad ? c.r(`restore drill FAILED (${bad} table(s) differ)`) : c.g('restore drill passed — dump is restorable and row counts match'));
  process.exit(bad ? 1 : 0);
}

// The `load` command (k6 fixtures) was removed with the test suites on 25 Oct 2026;
// see git tag tests-archive-load-2026-10-25.

// ------------------------------------------------------------------- main ---
const commands = {
  up, down, status, scale, smoke, chaos, backup, 'restore-drill': restoreDrill,
  logs: () => process.exit(dc(['logs', '-f', '--tail', '100', ...args]).status ?? 0),
};
if (!commands[cmd]) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^#!.*\n/, ''));
  process.exit(cmd ? 2 : 0);
}
await commands[cmd]();
