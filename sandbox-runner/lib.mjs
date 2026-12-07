/**
 * Sandbox runner: pure helpers (no I/O), unit-tested in test/lib.test.mjs.
 *
 * A job runs the project's own install and test commands in two fresh
 * containers built from pinned runtime images:
 *   1. deps:  network on (time-boxed), installs dependencies
 *   2. test:  network OFF, read-only root, non-root user, runs the tests
 * Both get hard CPU, memory, pids, time and output limits and drop all
 * capabilities. The GitHub token is only ever used by the runner process
 * to download the tarball; it never enters a job container.
 */

/** Runtime images pinned by digest (immutable). */
export const IMAGES = {
  node: 'node@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694',
  python: 'python@sha256:c5ba3deef00c7758561a0f03c26f44f10589263d40e732b8748e0d1f38f6dd89',
  go: 'golang@sha256:383395b794dffa5b53012a212365d40c8e37109a626ca30d6151c8348d380b5f',
}

export const LIMITS = {
  cpus: '1',
  memory: '512m',
  pids: 256,
  depsTimeoutMs: 300_000,
  testTimeoutMs: 300_000,
  outputBytes: 64 * 1024,
  tarballBytes: 50 * 1024 * 1024,
}

/** Pick the stack from the repository's top-level files. Null = unsupported. */
export function detectStack(files) {
  const has = (f) => files.includes(f)
  if (has('package.json')) return 'node'
  if (has('pyproject.toml') || has('requirements.txt') || has('setup.py')) return 'python'
  if (has('go.mod')) return 'go'
  return null
}

/** The project's own install and test commands per stack. */
export function commands(stack, files = []) {
  switch (stack) {
    case 'node':
      return {
        deps: files.includes('package-lock.json') ? 'npm ci --ignore-scripts --no-audit --no-fund' : 'npm install --ignore-scripts --no-audit --no-fund',
        test: 'npm test --silent',
      }
    case 'python':
      return {
        deps: files.includes('requirements.txt')
          ? 'pip install --no-cache-dir --target /work/.deps -r requirements.txt pytest'
          : 'pip install --no-cache-dir --target /work/.deps . pytest',
        test: 'PYTHONPATH=/work/.deps:/work python -m pytest -q -p no:cacheprovider',
      }
    case 'go':
      return { deps: 'go mod download', test: 'go test ./...' }
    default:
      return null
  }
}

/**
 * `docker create` arguments for one phase. Every phase drops all
 * capabilities, forbids privilege escalation and is resource-capped; the test
 * phase also has no network, a read-only root and an unprivileged user.
 */
export function createArgs({ name, image, phase, command }) {
  const common = [
    'create', '--name', name,
    '--cpus', LIMITS.cpus, '--memory', LIMITS.memory, '--memory-swap', LIMITS.memory,
    '--pids-limit', String(LIMITS.pids),
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    '--label', 'vinden.sandbox=1',
    '--workdir', '/work',
    '--env', 'HOME=/tmp', '--env', 'npm_config_cache=/tmp/.npm', '--env', 'GOCACHE=/tmp/.gocache',
    '--env', 'GOPATH=/work/.gopath', '--env', 'PYTHONDONTWRITEBYTECODE=1', '--env', 'CI=true',
  ]
  const phaseArgs =
    phase === 'deps'
      ? ['--network', 'bridge', '--tmpfs', '/tmp:rw,size=256m']
      : ['--network', 'none', '--read-only', '--tmpfs', '/tmp:rw,exec,size=256m', '--user', '65534:65534', '--env', 'GOFLAGS=-mod=mod']
  return [...common, ...phaseArgs, image, 'sh', '-c', command]
}

/** Keep the last `max` bytes of output (the end holds the test summary). */
export function capOutput(text, max = LIMITS.outputBytes) {
  const buf = Buffer.from(text)
  return buf.length <= max ? text : '…' + buf.subarray(buf.length - max).toString()
}

/** Best-effort test counts from common runners' summaries. */
export function parseTestCounts(stack, output, exitCode) {
  const num = (re) => {
    const m = output.match(re)
    return m ? Number(m[1]) : null
  }
  let passed = null
  let failed = null
  if (stack === 'node') {
    passed = num(/Tests:.*?(\d+) passed/) ?? num(/# pass (\d+)/) ?? num(/(\d+) passing/)
    failed = num(/Tests:.*?(\d+) failed/) ?? num(/# fail (\d+)/) ?? num(/(\d+) failing/)
  } else if (stack === 'python') {
    passed = num(/(\d+) passed/)
    failed = num(/(\d+) failed/)
  } else if (stack === 'go') {
    passed = (output.match(/^ok\s/gm) ?? []).length
    failed = (output.match(/^(FAIL|--- FAIL)/gm) ?? []).filter((l) => l.startsWith('--- FAIL')).length || (output.match(/^FAIL\s/gm) ?? []).length
  }
  if (passed == null && failed == null) {
    // No recognisable summary: count the whole run as one test.
    return exitCode === 0 ? { passed: 1, failed: 0 } : { passed: 0, failed: 1 }
  }
  return { passed: passed ?? 0, failed: failed ?? (exitCode === 0 ? 0 : 1) }
}

export const SHA_RE = /^[0-9a-f]{40}$/
export const REPO_RE = /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/
