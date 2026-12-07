/**
 * Sandbox runner (prototype, compose profile `sandbox`, OFF by default).
 *
 *   POST /run  { repo_url, commit_sha, token? }          a GitHub submission
 *   POST /run  { fixture, test_timeout_ms? }             local self-check fixtures
 *                                                        (SANDBOX_ALLOW_FIXTURES=true only)
 *   GET  /health
 *
 * This process holds the Docker socket, which is equivalent to root on the
 * host: see docs/security/sandbox-threat-model.md before enabling it anywhere.
 */
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { cpSync, createWriteStream, mkdtempSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { IMAGES, LIMITS, REPO_RE, SHA_RE, capOutput, commands, createArgs, detectStack, parseTestCounts } from './lib.mjs'

const PORT = Number(process.env.PORT || 8100)
const TOKEN = process.env.SANDBOX_SERVICE_TOKEN || ''
const ALLOW_FIXTURES = process.env.SANDBOX_ALLOW_FIXTURES === 'true'
const FIXTURES = new URL('./fixtures/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
let busy = false

function run(cmd, args, { timeoutMs = 120_000, onTimeout } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    const add = (d) => { out = capOutput(out + d.toString()) }
    child.stdout.on('data', add)
    child.stderr.on('data', add)
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; onTimeout?.(); child.kill('SIGKILL') }, timeoutMs)
    child.on('close', (code) => { clearTimeout(timer); resolve({ code: code ?? -1, out, timedOut }) })
  })
}
const docker = (args, opts) => run('docker', args, opts)

async function fetchSource(dir, repoUrl, sha, token) {
  const [, owner, repo] = repoUrl.match(REPO_RE)
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/tarball/${sha}`, {
    headers: {
      'User-Agent': 'vinden-sandbox',
      Accept: 'application/vnd.github+json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    redirect: 'follow', // a cross-origin redirect drops the Authorization header
    signal: AbortSignal.timeout(60_000),
  })
  if (!res.ok) throw Object.assign(new Error(`tarball http ${res.status}`), { reason: res.status === 404 ? 'commit_not_found' : 'source_unavailable' })
  const file = join(dir, '..', `${randomBytes(6).toString('hex')}.tgz`)
  let bytes = 0
  const limited = Readable.fromWeb(res.body).map((chunk) => {
    bytes += chunk.length
    if (bytes > LIMITS.tarballBytes) throw Object.assign(new Error('tarball too large'), { reason: 'source_too_large' })
    return chunk
  })
  await pipeline(limited, createWriteStream(file))
  const x = await run('tar', ['-xzf', file, '-C', dir, '--strip-components=1'])
  rmSync(file, { force: true })
  if (x.code !== 0) throw Object.assign(new Error('extract failed'), { reason: 'source_unavailable' })
}

async function phase({ id, phase, image, command, timeoutMs, srcDir }) {
  const name = `sbx-${id}-${phase}`
  const created = await docker(createArgs({ name, image, phase, command }))
  if (created.code !== 0) throw Object.assign(new Error(created.out), { reason: 'runner_error' })
  if (srcDir) {
    const cp = await docker(['cp', `${srcDir}/.`, `${name}:/work`])
    if (cp.code !== 0) throw Object.assign(new Error(cp.out), { reason: 'runner_error' })
  }
  const started = Date.now()
  const r = await docker(['start', '-a', name], { timeoutMs, onTimeout: () => spawn('docker', ['kill', name]) })
  return { name, exit: r.timedOut ? -1 : r.code, out: r.out, timedOut: r.timedOut, ms: Date.now() - started }
}

async function job(body) {
  const id = randomBytes(5).toString('hex')
  const root = mkdtempSync(join(tmpdir(), 'sbx-'))
  const src = join(root, 'src')
  const names = []
  const tmpImage = `vinden-sbx-${id}`
  try {
    rmSync(src, { recursive: true, force: true })
    if (body.fixture) {
      if (!ALLOW_FIXTURES || !/^[a-z0-9-]+$/.test(body.fixture) || !existsSync(join(FIXTURES, body.fixture))) {
        return { status: 'error', reason: 'fixture_not_allowed' }
      }
      cpSync(join(FIXTURES, body.fixture), src, { recursive: true })
    } else {
      if (!REPO_RE.test(body.repo_url ?? '') || !SHA_RE.test(body.commit_sha ?? '')) return { status: 'error', reason: 'invalid_request' }
      const { mkdirSync } = await import('node:fs')
      mkdirSync(src)
      await fetchSource(src, body.repo_url, body.commit_sha, body.token)
    }
    const files = readdirSync(src)
    const stack = detectStack(files)
    if (!stack) return { status: 'unsupported', reason: 'no_supported_stack', files: files.slice(0, 20) }
    const cmd = commands(stack, files)
    const testTimeoutMs = body.fixture && body.test_timeout_ms ? Math.min(Number(body.test_timeout_ms), LIMITS.testTimeoutMs) : LIMITS.testTimeoutMs

    const deps = await phase({ id, phase: 'deps', image: IMAGES[stack], command: cmd.deps, timeoutMs: LIMITS.depsTimeoutMs, srcDir: src })
    names.push(deps.name)
    if (deps.exit !== 0) {
      return { status: 'completed', stack, buildOk: false, testsPassed: 0, testsFailed: 0, timedOut: deps.timedOut, logExcerpt: capOutput(deps.out, 4000), durationsMs: { deps: deps.ms } }
    }
    const commit = await docker(['commit', deps.name, tmpImage])
    if (commit.code !== 0) throw Object.assign(new Error(commit.out), { reason: 'runner_error' })
    const t = await phase({ id, phase: 'test', image: tmpImage, command: cmd.test, timeoutMs: testTimeoutMs })
    names.push(t.name)
    const counts = t.timedOut ? { passed: 0, failed: 1 } : parseTestCounts(stack, t.out, t.exit)
    return {
      status: 'completed',
      stack,
      buildOk: true,
      testExit: t.exit,
      testsPassed: counts.passed,
      testsFailed: counts.failed,
      timedOut: t.timedOut,
      logExcerpt: capOutput(t.out, 4000),
      durationsMs: { deps: deps.ms, test: t.ms },
    }
  } catch (e) {
    return { status: 'error', reason: e.reason ?? 'runner_error' }
  } finally {
    for (const n of names) await docker(['rm', '-f', n])
    await docker(['rmi', '-f', tmpImage])
    rmSync(root, { recursive: true, force: true })
  }
}

function authorized(req) {
  const got = Buffer.from(String(req.headers['x-service-token'] ?? ''))
  const want = Buffer.from(TOKEN)
  return TOKEN.length > 0 && got.length === want.length && timingSafeEqual(got, want)
}

createServer(async (req, res) => {
  const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)) }
  if (req.method === 'GET' && req.url === '/health') return send(200, { ok: true, busy, fixtures: ALLOW_FIXTURES })
  if (req.method !== 'POST' || req.url !== '/run') return send(404, { reason: 'not_found' })
  if (!authorized(req)) return send(401, { reason: 'unauthorized' })
  if (busy) return send(503, { reason: 'busy' })
  let raw = ''
  for await (const chunk of req) { raw += chunk; if (raw.length > 16_384) return send(413, { reason: 'too_large' }) }
  let body
  try { body = JSON.parse(raw) } catch { return send(400, { reason: 'invalid_json' }) }
  busy = true
  try {
    send(200, await job(body))
  } finally {
    busy = false
  }
}).listen(PORT, () => console.log(`sandbox-runner on :${PORT} (fixtures ${ALLOW_FIXTURES ? 'on' : 'off'})`))
