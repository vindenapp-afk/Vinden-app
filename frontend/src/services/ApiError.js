/**
 * Error thrown by the API client for any non-2xx response (or a network
 * failure). Carries the HTTP status and the backend's problem-details body so
 * callers and error boundaries can branch on it (e.g. 429 → rate-limit toast,
 * 401 → sign out, `redirect` → route the user somewhere).
 */
export class ApiError extends Error {
  constructor(message, { status = 0, detail = null, body = null, isRedirect = false } = {}) {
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
