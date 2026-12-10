/**
 * Vinden proof-of-work verification for a work post.
 *   POST /works/:postId/verification  → request a run (200; 409 while processing)
 *   GET  /works/:postId/verification  → the report (public subset unless owner;
 *                                       scores only once verified)
 *
 * `client` is the object from `useApi()`.
 */
import type { ApiClient } from './client'

/**
 * Owner-visible failure reasons that mean verification itself was unavailable
 * (AI provider or sidecar down or misconfigured), not that the work is
 * lacking. Mirrors TEMPORARY_FAILURE_REASONS in
 * services/api/src/domain/verification/sidecar-failures.ts.
 */
const TEMPORARY_FAILURE_REASONS = new Set([
  'llm_auth_failed',
  'llm_model_unavailable',
  'llm_request_rejected',
  'llm_invalid_output',
  'llm_rate_limited',
  'llm_timeout',
  'llm_unavailable',
  'github_unreachable',
  'github_rate_limited',
  'github_unavailable',
  'sidecar_unavailable',
  'download_failed',
])

/** True when a failed run says nothing about the work itself. */
export function isTemporaryVerificationFailure(report: any) {
  return report?.status === 'failed' && TEMPORARY_FAILURE_REASONS.has(report?.failureReason)
}

/**
 * Collapse the report ({ status, verified, published, confidence, ... }) into a
 * single display label. `status` ∈ 'pending' | 'processing' | 'completed' |
 * 'unverifiable' | 'failed'.
 */
export function verificationStateLabel(report: any) {
  if (!report) return 'Not verified'
  if (report.verified) return 'Verified'
  switch (report.status) {
    case 'pending':
    case 'processing':
      return 'Verifying…'
    case 'failed':
      return isTemporaryVerificationFailure(report)
        ? 'Verification temporarily unavailable'
        : 'Verification failed'
    case 'completed':
      return 'Needs more evidence'
    case 'unverifiable':
      return 'Could not be verified'
    default:
      return 'Not verified'
  }
}

/** True while a run is in flight (so the CTA is disabled). */
export function isVerificationBusy(report: any) {
  return report?.status === 'pending' || report?.status === 'processing'
}

export const requestVerification = (client: ApiClient, postId: string) => client.post(`/works/${postId}/verification`, {})
export const getVerification = (client: ApiClient, postId: string) => client.get(`/works/${postId}/verification`)
