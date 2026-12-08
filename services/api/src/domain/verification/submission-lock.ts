/**
 * One-time verification (blueprint: verify once at the submitted commit).
 * A work with a GitHub submission whose run finished with a result
 * (`completed` or `unverifiable`) is never verified again: not by the manual
 * trigger, not by an edit re-submitting it. A `failed` run (provider outage,
 * GitHub access to reconnect) produced no result, so it may run again.
 */
export function isVerificationFinal(status: string | null | undefined): boolean {
  return status === 'completed' || status === 'unverifiable';
}

/** Failure reason when the author's GitHub access is gone and must be reconnected. */
export const GITHUB_RECONNECT_REASON = 'github_reconnect_required';
