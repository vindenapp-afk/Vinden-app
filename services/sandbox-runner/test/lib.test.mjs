import { test } from 'node:test'
import assert from 'node:assert/strict'
import { capOutput, commands, createArgs, detectStack, parseTestCounts, REPO_RE } from '../lib.mjs'

test('stack detection and the project own commands', () => {
  assert.equal(detectStack(['README.md', 'package.json']), 'node')
  assert.equal(detectStack(['pyproject.toml']), 'python')
  assert.equal(detectStack(['go.mod']), 'go')
  assert.equal(detectStack(['README.md']), null)
  assert.match(commands('node', ['package-lock.json']).deps, /npm ci --ignore-scripts/)
  assert.match(commands('node', []).deps, /npm install --ignore-scripts/)
  assert.equal(commands('rust'), null)
})

test('the test phase has no network, a read-only root and no privileges', () => {
  const args = createArgs({ name: 'x', image: 'img', phase: 'test', command: 'npm test' })
  const flag = (f) => args[args.indexOf(f) + 1]
  assert.equal(flag('--network'), 'none')
  assert.ok(args.includes('--read-only'))
  assert.equal(flag('--user'), '65534:65534')
  assert.equal(flag('--cap-drop'), 'ALL')
  assert.equal(flag('--security-opt'), 'no-new-privileges')
  assert.equal(flag('--pids-limit'), '256')
  assert.equal(flag('--memory'), flag('--memory-swap'))
  assert.ok(!args.join(' ').includes('docker.sock'))
  assert.ok(!args.some((a) => /token/i.test(a)))
})

test('the deps phase may use the network but is otherwise capped the same', () => {
  const args = createArgs({ name: 'x', image: 'img', phase: 'deps', command: 'npm ci' })
  assert.equal(args[args.indexOf('--network') + 1], 'bridge')
  assert.ok(args.includes('--cap-drop') && args.includes('--pids-limit'))
  assert.ok(!args.includes('--privileged'))
})

test('test counts from jest, node:test, pytest and go', () => {
  assert.deepEqual(parseTestCounts('node', 'Tests:       1 failed, 9 passed, 10 total', 1), { passed: 9, failed: 1 })
  assert.deepEqual(parseTestCounts('node', '# pass 4\n# fail 0', 0), { passed: 4, failed: 0 })
  assert.deepEqual(parseTestCounts('python', '3 failed, 12 passed in 0.5s', 1), { passed: 12, failed: 3 })
  assert.deepEqual(parseTestCounts('go', 'ok  \tex/a\t0.1s\nok  \tex/b\t0.2s\n', 0), { passed: 2, failed: 0 })
  assert.deepEqual(parseTestCounts('node', 'no summary here', 2), { passed: 0, failed: 1 })
})

test('output keeps the tail; only github.com repo URLs are accepted', () => {
  assert.equal(capOutput('abcdef', 3), '…def')
  assert.ok(REPO_RE.test('https://github.com/octocat/Hello-World'))
  assert.ok(!REPO_RE.test('https://evil.test/octocat/x'))
  assert.ok(!REPO_RE.test('https://github.com/octocat/x/../../y'))
})
