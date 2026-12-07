/**
 * Runs the local fixtures through a running sandbox-runner and checks the
 * isolation guarantees. Needs SANDBOX_ALLOW_FIXTURES=true on the runner.
 *   RUNNER_URL=http://127.0.0.1:8100 SANDBOX_SERVICE_TOKEN=... node services/sandbox-runner/selfcheck.mjs
 */
const URL_ = process.env.RUNNER_URL || 'http://127.0.0.1:8100'
const TOKEN = process.env.SANDBOX_SERVICE_TOKEN || 'dev-sandbox-token'
let fail = 0
const check = (ok, name, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + extra}`); if (!ok) fail++ }
async function runFixture(fixture, extra = {}) {
  const r = await fetch(`${URL_}/run`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-service-token': TOKEN },
    body: JSON.stringify({ fixture, ...extra }),
  })
  return r.json()
}
const unauth = await fetch(`${URL_}/run`, { method: 'POST', body: '{}' })
check(unauth.status === 401, 'runner refuses calls without the service token', `HTTP ${unauth.status}`)

const a = await runFixture('node-pass')
check(a.status === 'completed' && a.buildOk && a.testsPassed === 2 && a.testsFailed === 0, 'node project: 2 tests pass', JSON.stringify(a).slice(0, 300))
const b = await runFixture('python-mixed')
check(b.status === 'completed' && b.testsPassed === 1 && b.testsFailed === 1, 'python project: 1 pass, 1 fail', JSON.stringify(b).slice(0, 300))
const c = await runFixture('hostile')
check(c.status === 'completed' && c.testsFailed === 0 && c.testsPassed === 5, 'isolation holds: network, read-only root, non-root, pids cap, memory cap', (c.logExcerpt ?? JSON.stringify(c)).slice(-1500))
const d = await runFixture('timeout', { test_timeout_ms: 5000 })
check(d.status === 'completed' && d.timedOut === true && d.testsFailed === 1, 'a hanging test run is killed at the time limit', JSON.stringify(d).slice(0, 300))
const e = await runFixture('../etc')
check(e.status === 'error' && e.reason === 'fixture_not_allowed', 'fixture names cannot escape the fixtures folder', JSON.stringify(e))
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
process.exit(fail ? 1 : 0)
