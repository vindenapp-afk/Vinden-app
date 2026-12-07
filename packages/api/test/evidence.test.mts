// Evidence package view model (recruiter and candidate screens).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mapEvidence } from '../src/evidence.ts'

test('maps works with the submission commit and signal messages', () => {
  const vm = mapEvidence({
    sharedAt: '2026-12-08T00:00:00Z',
    sha256: 'f'.repeat(64),
    works: [{
      postId: 'p1', title: 'API', summary: null, skills: ['go'],
      submission: { repo: 'a/api', repoUrl: 'https://github.com/a/api', commitSha: 'abcdef0123456789abcdef0123456789abcdef01' },
      verification: { confidence: 72, workScore: 60, strongSignals: [{ code: 'x', message: 'Email matches' }], weakSignals: [] },
    }],
  })
  assert.equal(vm?.works[0].shortSha, 'abcdef0')
  assert.equal(vm?.works[0].commitUrl, 'https://github.com/a/api/tree/abcdef0123456789abcdef0123456789abcdef01')
  assert.deepEqual(vm?.works[0].strong, ['Email matches'])
})

test('no snapshot maps to null; a work without a submission has no commit', () => {
  assert.equal(mapEvidence(null), null)
  const vm = mapEvidence({ works: [{ postId: 'p', title: 't', verification: {} }] })
  assert.equal(vm?.works[0].repo, null)
  assert.equal(vm?.works[0].commitUrl, null)
})
