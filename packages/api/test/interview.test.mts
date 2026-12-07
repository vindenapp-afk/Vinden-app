// AI interview helpers shared by web and mobile.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { INTERVIEW_CONSENT_VERSION, ROLE_FAMILIES, interviewStatusLabel } from '../src/interview.ts'

test('status labels cover every session state', () => {
  assert.equal(interviewStatusLabel('in_progress'), 'In progress')
  assert.equal(interviewStatusLabel('completed'), 'Completed')
  assert.equal(interviewStatusLabel('budget_exhausted'), 'Ended early')
  assert.equal(interviewStatusLabel(null), 'Not started')
})

test('role families match the backend enum and the consent version fits its column', () => {
  assert.deepEqual(ROLE_FAMILIES.map((r) => r.key), ['backend', 'frontend', 'fullstack', 'data_ml', 'mobile', 'devops'])
  assert.ok(INTERVIEW_CONSENT_VERSION.length <= 40)
})
