/**
 * The per-author daily budget for verification runs. Every run costs LLM calls,
 * so the manual request route (rate-limit class `verification`) and the
 * automatic run after a work is created or edited share one counter: an edit
 * can no longer start runs past the cap (owner decision #9).
 */
export const VERIFICATION_DAILY_LIMIT = { limit: 5, windowMs: 86_400_000 } as const;

/** Recorded on a run the cap stopped. The author may request again later. */
export const VERIFICATION_LIMIT_REASON = 'verification_daily_limit';

/** Same key the rate-limit interceptor builds for the `verification` class. */
export function verificationLimitKey(userId: string): string {
  return `ratelimit:verification:${userId}`;
}
