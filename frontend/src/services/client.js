import { ApiError } from './ApiError.js'

/**
 * Framework-neutral fetch client for the Hatch backend. Ported from the Expo
 * app's `lib/api.ts` — same Authorization header, same FormData/empty-body
 * handling, same redirect convention — but fed by an injected `getToken` so
 * the web app can swap auth strategies later without touching a single call
 * site. (Auth is deferred for now; see src/state/AuthProvider.jsx.)
 *
 *   const client = createApiClient({ baseUrl, getToken })
 *   await client.get('/feed/home')
 *   await client.post('/posts', { contentText: 'hi' })
 */
export function createApiClient({ baseUrl, getToken }) {
  async function request(endpoint, options = {}) {
    const token = getToken ? await getToken() : null

    const headers = new Headers(options.headers)
    if (token) headers.set('Authorization', `Bearer ${token}`)
    if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json')
    }

    let response
    try {
      response = await fetch(`${baseUrl}${endpoint}`, { ...options, headers })
    } catch (cause) {
      throw new ApiError('Network request failed — is the backend running?', { status: 0, body: cause })
    }

    if (!response.ok) {
      const errorBody = await response.json().catch(() => null)
      if (errorBody?.redirect) {
        throw new ApiError('Redirect required', {
          status: response.status,
          body: errorBody,
          isRedirect: true,
        })
      }
      throw new ApiError(
        errorBody?.detail || errorBody?.message || `API request failed (${response.status})`,
        { status: response.status, detail: errorBody?.detail ?? null, body: errorBody },
      )
    }

    // Empty success bodies are common (204, or any void handler returning 200/201
    // with a zero-length body). Read as text and only parse if there's content.
    const text = await response.text()
    if (!text) return {}
    try {
      return JSON.parse(text)
    } catch {
      throw new ApiError('The server returned a malformed response.', { status: response.status })
    }
  }

  const body = (b) => (b instanceof FormData ? b : JSON.stringify(b))

  return {
    request,
    get: (endpoint) => request(endpoint, { method: 'GET' }),
    post: (endpoint, b) => request(endpoint, { method: 'POST', body: b === undefined ? undefined : body(b) }),
    put: (endpoint, b) => request(endpoint, { method: 'PUT', body: b === undefined ? undefined : body(b) }),
    patch: (endpoint, b) => request(endpoint, { method: 'PATCH', body: b === undefined ? undefined : body(b) }),
    del: (endpoint) => request(endpoint, { method: 'DELETE' }),

    /** Raw-text GET for non-JSON endpoints (e.g. the .ics calendar export). */
    getText: async (endpoint) => {
      const token = getToken ? await getToken() : null
      const headers = new Headers()
      if (token) headers.set('Authorization', `Bearer ${token}`)
      const response = await fetch(`${baseUrl}${endpoint}`, { method: 'GET', headers })
      const text = await response.text()
      if (!response.ok) throw new ApiError(text || 'API request failed', { status: response.status })
      return text
    },

    /**
     * Direct-to-S3 upload helper: PUT raw bytes at a presigned URL. Not routed
     * through `baseUrl` and deliberately sends no Authorization header (the
     * signature IS the auth). Used by the media flow (see api/media.js).
     */
    putBinary: async (presignedUrl, file, contentType) => {
      const response = await fetch(presignedUrl, {
        method: 'PUT',
        headers: contentType ? { 'Content-Type': contentType } : undefined,
        body: file,
      })
      if (!response.ok) throw new ApiError(`Upload failed (${response.status})`, { status: response.status })
    },
  }
}
