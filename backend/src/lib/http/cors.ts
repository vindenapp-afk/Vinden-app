import type { IncomingMessage } from 'http';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

/**
 * One CORS policy for HTTP (Nest/Express) and Socket.IO, derived from
 * CORS_ORIGINS + NODE_ENV.
 *
 * - CORS_ORIGINS lists exact browser origins (`https://host[:port]`,
 *   comma-separated). Only those are echoed back — never `*`.
 * - staging/production fail CLOSED: an empty, missing, wildcard or wholly
 *   invalid list means no cross-origin access at all (no CORS headers; foreign
 *   WebSocket handshakes refused). The config schema additionally refuses `*`
 *   there at boot.
 * - development/test with no list keep today's open behaviour for local work.
 * - Requests without an Origin header (curl, server-to-server, same-origin
 *   GETs) are never given CORS headers but are not blocked: CORS only governs
 *   what a *browser* page from another origin may read.
 * - Native apps DO send an Origin on WebSockets: React Native derives it from
 *   the socket URL (wss://api.host -> https://api.host; Android
 *   WebSocketModule.getDefaultOrigin). The mobile app is websocket-only, so
 *   the API's own public origin must be in CORS_ORIGINS wherever the app
 *   connects (staging: the CloudFront origin, already the web origin). The
 *   config schema therefore requires a valid list in production.
 */
export type CorsPolicy =
  | { mode: 'allowlist'; origins: ReadonlySet<string>; ignored: number }
  | { mode: 'closed'; reason: 'not-configured' | 'wildcard' | 'invalid'; ignored: number }
  | { mode: 'open-dev' };

const STRICT_ENVS = new Set(['staging', 'production']);

// Headers a cross-origin page may read (sliding session, tracing, rate limits).
export const CORS_EXPOSED_HEADERS = [
  'X-Session-Token',
  'X-Request-Id',
  'Retry-After',
  'X-RateLimit-Remaining',
];

/** `https://host[:port]` (optionally with a trailing `/`) → canonical origin, else null. */
export function normalizeOrigin(entry: string): string | null {
  let url: URL;
  try {
    url = new URL(entry);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
  return url.origin;
}

export function resolveCorsPolicy(env: { NODE_ENV?: string; CORS_ORIGINS?: string }): CorsPolicy {
  const strict = STRICT_ENVS.has(env.NODE_ENV ?? '');
  const entries = (env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (entries.includes('*')) {
    // The wildcard alone decides: closed in strict envs regardless of the rest.
    return strict ? { mode: 'closed', reason: 'wildcard', ignored: 0 } : { mode: 'open-dev' };
  }
  const valid = entries.map(normalizeOrigin).filter((o): o is string => o !== null);
  const ignored = entries.length - valid.length;
  if (valid.length) return { mode: 'allowlist', origins: new Set(valid), ignored };
  if (strict)
    return { mode: 'closed', reason: entries.length ? 'invalid' : 'not-configured', ignored };
  return { mode: 'open-dev' };
}

/** Whether a browser page from `origin` may talk to the API. */
export function isOriginAllowed(policy: CorsPolicy, origin: string): boolean {
  if (policy.mode === 'open-dev') return true;
  if (policy.mode === 'closed') return false;
  const canonical = normalizeOrigin(origin);
  return canonical !== null && policy.origins.has(canonical);
}

/** Nest `enableCors` options, or null when CORS must stay off entirely. */
export function httpCorsOptions(policy: CorsPolicy): CorsOptions | null {
  if (policy.mode === 'closed') return null;
  if (policy.mode === 'open-dev') return { exposedHeaders: CORS_EXPOSED_HEADERS };
  return {
    // Echo the request's own origin only when allowlisted; `false` sends no
    // CORS headers (no Origin → nothing to allow).
    origin: (origin, cb) =>
      cb(null, origin !== undefined && isOriginAllowed(policy, origin) ? origin : false),
    exposedHeaders: CORS_EXPOSED_HEADERS,
  };
}

/**
 * Socket.IO server options. `cors` covers the polling transport's response
 * headers; `allowRequest` is what actually refuses a handshake (browsers do not
 * apply CORS to WebSocket upgrades), so a foreign browser origin gets 403 on
 * both transports. Re-reads the policy per request so tests and the gateway
 * decorator (evaluated at import time) see the live configuration.
 */
export function socketIoCorsOptions(
  getPolicy: () => CorsPolicy = () => resolveCorsPolicy(process.env),
) {
  return {
    cors: {
      origin: (
        origin: string | undefined,
        cb: (err: Error | null, allow?: string | boolean) => void,
      ) => {
        const policy = getPolicy();
        if (policy.mode === 'open-dev') return cb(null, '*');
        cb(null, origin !== undefined && isOriginAllowed(policy, origin) ? origin : false);
      },
    },
    allowRequest: (
      req: IncomingMessage,
      cb: (err: string | null | undefined, success: boolean) => void,
    ) => {
      const origin = req.headers.origin;
      cb(null, origin === undefined || isOriginAllowed(getPolicy(), origin));
    },
  };
}

/** One log line describing the active policy (origins are public; no secrets). */
export function describeCorsPolicy(policy: CorsPolicy): string {
  if (policy.mode === 'open-dev') return 'CORS: open (development/test, no allowlist)';
  if (policy.mode === 'closed')
    return `CORS: closed (${policy.reason}${policy.ignored ? `, ${policy.ignored} invalid entr${policy.ignored === 1 ? 'y' : 'ies'} ignored` : ''})`;
  return `CORS: allowlist [${[...policy.origins].join(', ')}]${policy.ignored ? ` (${policy.ignored} invalid ignored)` : ''}`;
}
