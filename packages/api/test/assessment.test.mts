// Assessment display helpers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dimensionScoreLabel } from '../src/assessment.ts'
import { mapEvidence } from '../src/evidence.ts'

test('a dimension that was not assessed never shows as zero', () => {
  assert.equal(dimensionScoreLabel({ assessed: false, score: null }), 'Not assessed')
  assert.equal(dimensionScoreLabel({ assessed: true, score: 0 }), '0')
  assert.equal(dimensionScoreLabel({ assessed: true, score: 81 }), '81')
})

test('the evidence view model carries the frozen assessment report', () => {
  const vm = mapEvidence({ works: [{ postId: 'p', title: 't', verification: {}, assessment: { roleFamily: 'backend' } }] })
  assert.equal(vm?.works[0].assessment.roleFamily, 'backend')
})
