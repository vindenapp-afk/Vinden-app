import { useAuth } from '@clerk/clerk-expo';
import { useCallback, useRef } from 'react';

export const useApiClient = () => {
  const { getToken } = useAuth();

  // Clerk's getToken is NOT referentially stable across renders. Hold it in a ref
  // so `request` (and thus get/post/put/delete) keep a stable identity — otherwise
  // any effect that depends on these functions re-runs every render, causing an
  // infinite fetch loop (and eventually 429s).
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const apiUrl = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api/v1';

  const request = useCallback(
    async (endpoint: string, options: RequestInit = {}) => {
      const token = await getTokenRef.current();

      const headers = new Headers(options.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
        headers.set('Content-Type', 'application/json');
      }

      const response = await fetch(`${apiUrl}${endpoint}`, {
        ...options,
        headers,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        if (errorData?.redirect) {
          throw { isRedirect: true, ...errorData };
        }
        throw new Error(errorData?.detail || errorData?.message || 'API request failed');
      }

      // Empty success bodies are common: 204 No Content, but also 200/201 from
      // any handler that returns void (POST /communities/:id/leave and friends —
      // Nest sends 201 with a zero-length body unless the route declares
      // @HttpCode(204)). Calling .json() on those throws "JSON Parse error:
      // Unexpected end of input", surfacing as a bogus failure on an action
      // that actually succeeded. Read the body as text and only parse if there
      // is something to parse.
      const text = await response.text();
      if (!text) return {};
      try {
        return JSON.parse(text);
      } catch {
        throw new Error('The server returned a malformed response.');
      }
    },
    [apiUrl],
  );

  return {
    get: useCallback((endpoint: string) => request(endpoint, { method: 'GET' }), [request]),
    post: useCallback(
      (endpoint: string, body?: any) =>
        request(endpoint, {
          method: 'POST',
          body: body instanceof FormData ? body : JSON.stringify(body),
        }),
      [request],
    ),
    put: useCallback(
      (endpoint: string, body?: any) =>
        request(endpoint, {
          method: 'PUT',
          body: body instanceof FormData ? body : JSON.stringify(body),
        }),
      [request],
    ),
    patch: useCallback(
      (endpoint: string, body?: any) =>
        request(endpoint, {
          method: 'PATCH',
          body: body instanceof FormData ? body : JSON.stringify(body),
        }),
      [request],
    ),
    delete: useCallback((endpoint: string) => request(endpoint, { method: 'DELETE' }), [request]),
    /**
     * Raw-text GET for endpoints that don't serve JSON (today: the .ics calendar
     * export, which is `text/calendar`). `get` would try to JSON.parse the body
     * and report a malformed response on a perfectly good file.
     */
    getText: useCallback(
      async (endpoint: string): Promise<string> => {
        const token = await getTokenRef.current();
        const headers = new Headers();
        if (token) headers.set('Authorization', `Bearer ${token}`);
        const response = await fetch(`${apiUrl}${endpoint}`, { method: 'GET', headers });
        const text = await response.text();
        if (!response.ok) {
          throw new Error(text || 'API request failed');
        }
        return text;
      },
      [apiUrl],
    ),
  };
};
