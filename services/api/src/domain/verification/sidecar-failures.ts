/**
 * How the verification worker reacts to a non-OK answer from the AI sidecar.
 *
 * The sidecar classifies provider failures (services/ai/app/provider_errors.py)
 * and answers with a stable `reason`. This module turns that into one of four
 * worker decisions, so a rejected API key is not retried three times and then
 * blamed on the user's document:
 *
 *   reason                              decision         attempts  requeue tool
 *   llm_auth_failed, llm_model_unavailable  provider_config  1         yes
 *   llm_request_rejected                permanent        1         no
 *   llm_invalid_output                  invalid_output   2         no
 *   llm_rate_limited (429)              transient        3, waits Retry-After
 *   llm_timeout, llm_unavailable, github_*, 5xx, unknown, network
 *                                       transient        3         no
 *
 * (422 answers never reach this module: they are terminal `unverifiable` /
 * `failed` results decided by the worker as before.)
 *
 * Retry ownership is BullMQ's: the sidecar's SDK clients make one attempt per
 * call, so attempts here are the only multiplier.
 */
import { UnrecoverableError } from 'bullmq';

/** Failures an operator fixes in configuration; the only ones the requeue command touches. */
export const PROVIDER_CONFIG_REASONS = ['llm_auth_failed', 'llm_model_unavailable'] as const;
export type ProviderConfigReason = (typeof PROVIDER_CONFIG_REASONS)[number];

/** Reasons that describe our side being unavailable, never the user's document. */
export const TEMPORARY_FAILURE_REASONS: ReadonlySet<string> = new Set([
  ...PROVIDER_CONFIG_REASONS,
  'llm_request_rejected',
  'llm_invalid_output',
  'llm_rate_limited',
  'llm_timeout',
  'llm_unavailable',
  'github_unreachable',
  'github_rate_limited',
  'github_unavailable', // the author's GitHub token could not be refreshed (GitHub down)
  'sidecar_unavailable',
]);

const TRANSIENT_REASONS = new Set([
  'llm_rate_limited',
  'llm_timeout',
  'llm_unavailable',
  'github_unreachable',
  'github_rate_limited',
]);

/** Retry-After above this is clamped; the job is retried again later anyway. */
export const MAX_RETRY_AFTER_MS = 60_000;
/** BullMQ backoff base for the verification queue (matches queue.module). */
export const VERIFICATION_BACKOFF_BASE_MS = 2_000;
/** Custom backoff type name registered on the verification queue + worker. */
export const VERIFICATION_BACKOFF_TYPE = 'verification';

export type SidecarFailure =
  | { decision: 'provider_config'; reason: ProviderConfigReason }
  | { decision: 'permanent'; reason: string }
  | { decision: 'invalid_output'; reason: 'llm_invalid_output' }
  | { decision: 'transient'; reason: string; retryAfterMs: number | null };

export function isProviderConfigReason(reason: unknown): reason is ProviderConfigReason {
  return (PROVIDER_CONFIG_REASONS as readonly unknown[]).includes(reason);
}

/** Retry-After (delta-seconds or HTTP date) in ms, clamped; null if absent or unusable. */
export function parseRetryAfterMs(value: string | null | undefined, now = Date.now()): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  let ms: number;
  if (/^\d+(\.\d+)?$/.test(trimmed)) ms = Number(trimmed) * 1000;
  else {
    const at = Date.parse(trimmed);
    if (Number.isNaN(at)) return null;
    ms = at - now;
  }
  return Math.min(Math.max(Math.round(ms), 0), MAX_RETRY_AFTER_MS);
}

function reasonOf(body: unknown): string | null {
  const b = body as { reason?: unknown; detail?: { reason?: unknown } | unknown } | null;
  const r = b?.reason ?? (b?.detail as { reason?: unknown } | undefined)?.reason ?? b?.detail;
  return typeof r === 'string' ? r : null;
}

/** Classify a non-OK, non-422 sidecar answer. */
export function classifySidecarFailure(
  status: number,
  body: unknown,
  retryAfterHeader: string | null,
): SidecarFailure {
  const reason = reasonOf(body);
  if (isProviderConfigReason(reason)) return { decision: 'provider_config', reason };
  if (reason === 'llm_request_rejected') return { decision: 'permanent', reason };
  if (reason === 'llm_invalid_output') return { decision: 'invalid_output', reason };
  const fromBody =
    typeof (body as { retry_after_s?: unknown } | null)?.retry_after_s === 'number'
      ? Math.min(Math.round((body as { retry_after_s: number }).retry_after_s * 1000), MAX_RETRY_AFTER_MS)
      : null;
  const retryAfterMs = status === 429 ? (parseRetryAfterMs(retryAfterHeader) ?? fromBody) : null;
  if (reason && TRANSIENT_REASONS.has(reason)) return { decision: 'transient', reason, retryAfterMs };
  // Unknown 5xx / proxy errors / unlabelled answers: assume the sidecar side is down.
  return { decision: 'transient', reason: 'sidecar_unavailable', retryAfterMs };
}

/** A failure BullMQ should retry; carries the reason recorded if retries run out. */
export class SidecarRetryableError extends Error {
  constructor(
    readonly reason: string,
    readonly retryAfterMs: number | null = null,
    detail?: string,
  ) {
    super(`vinden-service ${reason}${detail ? `: ${detail}` : ''}`);
    this.name = 'SidecarRetryableError';
  }
}

/** A failure that must not be retried (BullMQ fails the job on the first attempt). */
export class SidecarPermanentError extends UnrecoverableError {
  constructor(readonly reason: string) {
    super(`vinden-service ${reason} (not retried)`);
    this.name = 'UnrecoverableError'; // BullMQ also matches on the name
  }
}

/**
 * BullMQ backoff for the verification queue: the queue's exponential backoff
 * (2 s, 4 s, ...), or the provider's Retry-After when that is longer.
 */
export function verificationBackoff(
  attemptsMade: number,
  _type?: string,
  err?: Error,
  job?: { opts?: { backoff?: number | { delay?: number } } },
): number {
  const configured = job?.opts?.backoff;
  const base =
    typeof configured === 'number' ? configured : (configured?.delay ?? VERIFICATION_BACKOFF_BASE_MS);
  const exponential = Math.round(base * 2 ** Math.max(attemptsMade - 1, 0));
  const retryAfter = err instanceof SidecarRetryableError ? err.retryAfterMs : null;
  return retryAfter != null ? Math.max(exponential, retryAfter) : exponential;
}

/** The reason recorded on the run once retries are exhausted. */
export function exhaustedReason(err: unknown): string {
  return err instanceof SidecarRetryableError ? err.reason : 'sidecar_unavailable';
}

/** Notification text for `work.verification.failed`. */
export function verificationFailedCopy(reason: unknown): string {
  if (isProviderConfigReason(reason)) {
    return 'Verification is temporarily unavailable. Your work is saved and stays private, and we will verify it once the service is back. No action needed.';
  }
  if (reason === 'github_reconnect_required') {
    return 'Vinden lost access to your GitHub repository. Reconnect GitHub in Settings, then verify the work again.';
  }
  if (typeof reason === 'string' && TEMPORARY_FAILURE_REASONS.has(reason)) {
    return 'Verification is temporarily unavailable. Your work is saved and stays private. Please try verifying again later.';
  }
  if (reason === 'verification_daily_limit') {
    return 'You reached today’s verification limit. Your work is saved and stays private. Request verification again tomorrow.';
  }
  if (reason === 'download_failed') {
    // A host outage or a broken / unshared link: both are fixable, neither is final.
    return 'We could not download the linked source. Check that the link opens and is shared publicly, then request verification again. Your work stays private until then.';
  }
  if (reason === 'repo_not_accessible') {
    return 'We could not open the repository. Check that Vinden can still access it on GitHub, then request verification again. Your work stays private until then.';
  }
  return 'We couldn’t verify your work — update it to publish';
}
