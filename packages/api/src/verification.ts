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
 * Collapse the report ({ status, verified, published, confidence, ... }) into a
 * single display label. `status` ∈ 'pending' | 'processing' | 'completed' | 'failed'.
 */
export function verificationStateLabel(report: any) {
  if (!report) return 'Not verified'
  if (report.verified) return 'Verified'
  switch (report.status) {
    case 'pending':
    case 'processing':
      return 'Verifying…'
    case 'failed':
      return 'Verification failed'
    case 'completed':
      return 'Needs more evidence'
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
