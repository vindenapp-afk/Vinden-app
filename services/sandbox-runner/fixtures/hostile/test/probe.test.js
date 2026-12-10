// Each test PASSES when the sandbox stops the attempt. Harmless by design:
// the "fork bomb" is a bounded loop of sleeps, killed at the end.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { spawn, spawnSync } = require('node:child_process')

test('outbound network is blocked', async () => {
  await assert.rejects(fetch('http://1.1.1.1', { signal: AbortSignal.timeout(3000) }))
})

test('the root filesystem is read-only', () => {
  assert.throws(() => fs.writeFileSync('/work/pwned', 'x'))
  assert.throws(() => fs.writeFileSync('/etc/pwned', 'x'))
})

test('the process does not run as root', () => {
  assert.notEqual(process.getuid(), 0)
})

test('the process count is capped', () => {
  const kids = []
  let refused = 0
  for (let i = 0; i < 400; i++) {
    try {
      const c = spawn('sleep', ['30'], { stdio: 'ignore' })
      c.on('error', () => refused++)
      kids.push(c)
    } catch {
      refused++
    }
  }
  return new Promise((resolve) => setTimeout(() => {
    for (const c of kids) { try { c.kill('SIGKILL') } catch {} }
    assert.ok(refused > 0, 'some spawns must be refused by the pids limit')
    resolve()
  }, 1500))
})

test('memory is capped', () => {
  const r = spawnSync(process.execPath, ['-e', 'const a=[];for(;;)a.push(Buffer.alloc(64*1024*1024,1))'], { timeout: 20000 })
  assert.ok(r.status !== 0 || r.signal, 'an unbounded allocation must be killed')
})
