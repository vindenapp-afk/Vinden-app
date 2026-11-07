// Verification labels shown on web and mobile.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isTemporaryVerificationFailure, verificationStateLabel } from '../src/verification.ts'

test('provider and sidecar outages read as temporarily unavailable', () => {
  for (const failureReason of ['llm_auth_failed', 'llm_model_unavailable', 'llm_unavailable', 'llm_rate_limited', 'llm_timeout', 'llm_invalid_output', 'sidecar_unavailable']) {
    const report = { status: 'failed', failureReason }
    assert.equal(isTemporaryVerificationFailure(report), true, failureReason)
    assert.equal(verificationStateLabel(report), 'Verification temporarily unavailable')
  }
})

test('other outcomes keep their labels', () => {
  assert.equal(verificationStateLabel({ status: 'failed', failureReason: 'no_extractable_text' }), 'Verification failed')
  assert.equal(verificationStateLabel({ status: 'failed' }), 'Verification failed')
  assert.equal(verificationStateLabel({ status: 'completed', verified: false }), 'Needs more evidence')
  assert.equal(verificationStateLabel({ status: 'completed', verified: true }), 'Verified')
  assert.equal(verificationStateLabel({ status: 'processing' }), 'Verifying…')
  assert.equal(verificationStateLabel(null), 'Not verified')
  // The public report carries no failureReason: never claims an outage.
  assert.equal(isTemporaryVerificationFailure({ status: 'failed' }), false)
})
