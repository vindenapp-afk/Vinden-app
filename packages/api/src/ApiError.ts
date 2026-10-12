/**
 * Error thrown by the API client for any non-2xx response (or a network
 * failure). Carries the HTTP status and the backend's problem-details body so
 * callers and error boundaries can branch on it (e.g. 429 → rate-limit toast,
 * 401 → sign out, `redirect` → route the user somewhere).
 *
 * Ported verbatim from frontend/src/services/ApiError.js.
 */
export type ApiErrorOptions = {
  status?: number
  detail?: unknown
  body?: unknown
  isRedirect?: boolean
}

export class ApiError extends Error {
  status: number
  detail: unknown
  body: unknown
  isRedirect: boolean

  constructor(message: string, { status = 0, detail = null, body = null, isRedirect = false }: ApiErrorOptions = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
    this.body = body
    this.isRedirect = isRedirect
  }

  get isRateLimited() {
    return this.status === 429
  }

  get isUnauthorized() {
    return this.status === 401
  }
}

/**
 * Query retry policy shared by the web and native clients.
 *
 * Only failures that can plausibly succeed on a second attempt are retried:
 * network errors (status 0), timeouts (408) and 5xx. Every other 4xx — 400,
 * 403, 404, 409, 422 and the explicit 401/429 — is a definitive answer from the
 * server; retrying only delays the error UI (≈3 s of backoff) and spends the
 * user's per-minute rate-limit budget on calls that cannot change the result.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError) {
    if (error.isUnauthorized || error.isRateLimited) return false;
    if (error.status >= 400 && error.status < 500 && error.status !== 408) return false;
  }
  return failureCount < 2;
}
