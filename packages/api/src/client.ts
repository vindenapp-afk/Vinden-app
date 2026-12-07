import { ApiError } from "./ApiError";

export type GetToken = () => Promise<string | null | undefined>;

export type RequestOptions = Omit<RequestInit, "method" | "body">;

export function createSessionScope() {
  let controller = new AbortController();
  let version = 0;
  return {
    get signal() {
      return controller.signal;
    },
    get version() {
      return version;
    },
    advance() {
      version++;
      controller.abort();
      controller = new AbortController();
    },
  };
}

export type ApiClient = {
  request: (endpoint: string, options?: RequestInit) => Promise<any>;
  get: (endpoint: string, options?: RequestOptions) => Promise<any>;
  post: (endpoint: string, body?: unknown) => Promise<any>;
  put: (endpoint: string, body?: unknown) => Promise<any>;
  patch: (endpoint: string, body?: unknown) => Promise<any>;
  del: (endpoint: string) => Promise<any>;
  getText: (endpoint: string, options?: RequestOptions) => Promise<string>;
  putBinary: (
    presignedUrl: string,
    file: Blob,
    contentType?: string,
    options?: RequestOptions,
  ) => Promise<void>;
};

/**
 * Framework-neutral fetch client for the Hatch backend. Ported from
 * frontend/src/services/client.js (itself ported from the old Expo app's
 * `lib/api.ts`) — same Authorization header, same FormData/empty-body
 * handling, same redirect convention. `getToken` is injected so this file
 * doesn't care whether it's backed by localStorage (web) or SecureStore
 * (this app).
 *
 *   const client = createApiClient({ baseUrl, getToken })
 *   await client.get('/works/feed')
 *   await client.post('/portfolios', { title: 'My work', workType: 'other' })
 */
export function createApiClient({
  baseUrl,
  getToken,
  timeoutMs = 30_000,
  uploadTimeoutMs = 120_000,
  getSessionSignal,
  onUnauthorized,
  onSessionRenewed,
}: {
  baseUrl: string;
  getToken?: GetToken;
  timeoutMs?: number;
  uploadTimeoutMs?: number;
  getSessionSignal?: () => AbortSignal;
  onUnauthorized?: () => void;
  /**
   * Called when the server slides the session and returns a fresh token in the
   * `X-Session-Token` response header. The caller must store it (replace, do
   * NOT clear caches — it is the same session and the same user).
   */
  onSessionRenewed?: (token: string) => void;
}): ApiClient {
  if (![timeoutMs, uploadTimeoutMs].every((n) => Number.isFinite(n) && n > 0)) {
    throw new Error("API timeouts must be positive finite numbers.");
  }
  const pendingWrites = new Map<string, string>();
  let writeScope: AbortSignal | undefined;
  let sequence = 0;
  function operationKey() {
    return (
      globalThis.crypto?.randomUUID?.() ||
      `${Date.now().toString(36)}-${++sequence}-${Math.random().toString(36).slice(2)}`
    );
  }

  // Cover token lookup and response-body consumption as well as fetch headers.
  // Caller cancellation remains an AbortError; a deadline is a retryable network error.
  async function bounded<T>(
    options: RequestInit,
    duration: number,
    work: (signal: AbortSignal) => Promise<T>,
    checkAuth = true,
  ): Promise<T> {
    const controller = new AbortController();
    const aborted = () => {
      const error = new Error("Request cancelled.");
      error.name = "AbortError";
      return error;
    };
    const sessionSignal = getSessionSignal?.();
    const parents = [options.signal, sessionSignal].filter(
      (s): s is AbortSignal => !!s,
    );
    if (parents.some((s) => s.aborted)) throw aborted();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancel = () => {};
    const interrupted = new Promise<never>((_, reject) => {
      cancel = () => {
        reject(aborted());
        controller.abort();
      };
      for (const parent of parents)
        parent.addEventListener("abort", cancel, { once: true });
      timer = setTimeout(() => {
        reject(
          new ApiError("The request timed out. Please try again.", {
            status: 0,
            detail: "timeout",
          }),
        );
        controller.abort();
      }, duration);
    });
    try {
      return await Promise.race([work(controller.signal), interrupted]);
    } catch (error) {
      if (
        checkAuth &&
        error instanceof ApiError &&
        error.isUnauthorized &&
        !sessionSignal?.aborted
      )
        onUnauthorized?.();
      throw error;
    } finally {
      clearTimeout(timer);
      for (const parent of parents) parent.removeEventListener("abort", cancel);
    }
  }

  async function request(endpoint: string, options: RequestInit = {}) {
    return bounded(options, timeoutMs, async (signal) => {
      const token = getToken ? await getToken() : null;
      if (signal.aborted) {
        const e = new Error("Request cancelled.");
        e.name = "AbortError";
        throw e;
      }

      const headers = new Headers(options.headers);
      if (token) headers.set("Authorization", `Bearer ${token}`);
      const scope = getSessionSignal?.();
      if (scope !== writeScope) {
        pendingWrites.clear();
        writeScope = scope;
      }
      const method = (options.method || "GET").toUpperCase();
      let writeFingerprint: string | undefined;
      if (
        token &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(method) &&
        !(options.body instanceof FormData) &&
        !headers.has("Idempotency-Key")
      ) {
        writeFingerprint = JSON.stringify([
          token,
          endpoint,
          method,
          options.body ?? null,
        ]);
        const key = pendingWrites.get(writeFingerprint) || operationKey();
        pendingWrites.set(writeFingerprint, key);
        headers.set("Idempotency-Key", key);
      }
      if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
        headers.set("Content-Type", "application/json");
      }

      let response: Response;
      try {
        response = await fetch(`${baseUrl}${endpoint}`, {
          ...options,
          headers,
          signal,
        });
      } catch (cause) {
        if (signal.aborted) throw cause;
        throw new ApiError("Network request failed — is the backend running?", {
          status: 0,
          body: cause,
        });
      }

      // Sliding session: the server returns a fresh token near expiry. Accept
      // it only for a request we actually authenticated with the current token.
      const renewed = token ? (response.headers?.get?.("x-session-token") ?? null) : null;
      if (renewed && renewed !== token && !signal.aborted) {
        try {
          onSessionRenewed?.(renewed);
        } catch {
          /* storage failure must not fail the request that carried it */
        }
      }

      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        if (errorBody?.redirect) {
          throw new ApiError("Redirect required", {
            status: response.status,
            body: errorBody,
            isRedirect: true,
          });
        }
        throw new ApiError(
          validationMessage(errorBody) ||
            errorBody?.detail ||
            errorBody?.message ||
            `API request failed (${response.status})`,
          {
            status: response.status,
            detail: errorBody?.detail ?? null,
            body: errorBody,
          },
        );
      }

      // Empty success bodies are common (204, or any void handler returning
      // 200/201 with a zero-length body). Read as text and only parse if there's content.
      const text = await response.text();
      const finishWrite = () => {
        if (
          writeFingerprint &&
          pendingWrites.get(writeFingerprint) === headers.get("Idempotency-Key")
        )
          pendingWrites.delete(writeFingerprint);
      };
      if (!text) {
        finishWrite();
        return {};
      }
      try {
        const parsed = JSON.parse(text);
        finishWrite();
        return parsed;
      } catch {
        throw new ApiError("The server returned a malformed response.", {
          status: response.status,
        });
      }
    });
  }

  const body = (b: unknown) => (b instanceof FormData ? b : JSON.stringify(b));

  return {
    request,
    get: (endpoint, options) =>
      request(endpoint, { ...options, method: "GET" }),
    post: (endpoint, b) =>
      request(endpoint, {
        method: "POST",
        body: b === undefined ? undefined : (body(b) as BodyInit),
      }),
    put: (endpoint, b) =>
      request(endpoint, {
        method: "PUT",
        body: b === undefined ? undefined : (body(b) as BodyInit),
      }),
    patch: (endpoint, b) =>
      request(endpoint, {
        method: "PATCH",
        body: b === undefined ? undefined : (body(b) as BodyInit),
      }),
    del: (endpoint) => request(endpoint, { method: "DELETE" }),

    /** Raw-text GET for non-JSON endpoints (e.g. the .ics calendar export). */
    getText: async (endpoint: string, options: RequestOptions = {}) =>
      bounded(options, timeoutMs, async (signal) => {
        const token = getToken ? await getToken() : null;
        if (signal.aborted) {
          const e = new Error("Request cancelled.");
          e.name = "AbortError";
          throw e;
        }
        const headers = new Headers(options.headers);
        if (token) headers.set("Authorization", `Bearer ${token}`);
        const response = await fetch(`${baseUrl}${endpoint}`, {
          ...options,
          method: "GET",
          headers,
          signal,
        });
        const text = await response.text();
        if (!response.ok)
          throw new ApiError(text || "API request failed", {
            status: response.status,
          });
        return text;
      }),

    /**
     * Direct-to-S3 upload helper: PUT raw bytes at a presigned URL. Not routed
     * through `baseUrl` and deliberately sends no Authorization header (the
     * signature IS the auth). `file` is a Blob (e.g. from
     * `await (await fetch(pickerAsset.uri)).blob()` for an expo-image-picker result).
     */
    putBinary: async (
      presignedUrl: string,
      file: Blob,
      contentType?: string,
      options: RequestOptions = {},
    ) =>
      bounded(
        options,
        uploadTimeoutMs,
        async (signal) => {
          const response = await fetch(presignedUrl, {
            method: "PUT",
            headers: contentType ? { "Content-Type": contentType } : undefined,
            body: file,
            signal,
          });
          if (!response.ok)
            throw new ApiError(`Upload failed (${response.status})`, {
              status: response.status,
            });
        },
        false,
      ),
  };
}

/**
 * 422 validation errors carry `errors: [{ path, message }]`. Surface the first
 * one ("Meeting link: Invalid url") instead of the generic "request parameters
 * were invalid" so forms can tell the user which field to fix.
 */
export function validationMessage(body: any): string | null {
  const issue = Array.isArray(body?.errors) ? body.errors[0] : null;
  if (!issue || typeof issue.message !== "string") return null;
  const field = Array.isArray(issue.path) && issue.path.length ? String(issue.path[issue.path.length - 1]) : "";
  const label = field
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLowerCase();
  return label ? `${label.charAt(0).toUpperCase()}${label.slice(1)}: ${issue.message}` : issue.message;
}
