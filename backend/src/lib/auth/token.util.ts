/**
 * Minimal HS256 JWT, signed and verified with **Web Crypto**
 * (`globalThis.crypto.subtle`). No `jsonwebtoken` / `jose` dependency — this
 * runs identically on Node 22 and on Cloudflare Workers, which is a deliberate
 * portability constraint for future hosting.
 *
 * Payload contract (`typ: 'local'`):
 *   sub   — the user's `clerk_id` value (so the auth guard + realtime gateway,
 *           which both look users up by `clerk_id`, need no changes)
 *   uid   — the internal user UUID
 *   email — primary email (optional)
 */
import { b64urlDecode, b64urlEncode } from './base64url';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface JwtPayload {
  sub: string;
  uid: string;
  email?: string;
  jti?: string;
  typ: 'local';
  iat: number;
  exp: number;
}

function b64urlJson(value: unknown): string {
  return b64urlEncode(encoder.encode(JSON.stringify(value)));
}

function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret) as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function signJwt(
  claims: { sub: string; uid: string; email?: string; jti?: string },
  secret: string,
  ttlSeconds: number,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload: JwtPayload = {
    sub: claims.sub,
    uid: claims.uid,
    ...(claims.email ? { email: claims.email } : {}),
    ...(claims.jti ? { jti: claims.jti } : {}),
    typ: 'local',
    iat: now,
    exp: now + ttlSeconds,
  };
  const signingInput = `${b64urlJson(header)}.${b64urlJson(payload)}`;
  const key = await hmacKey(secret);
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput) as BufferSource),
  );
  return `${signingInput}.${b64urlEncode(sig)}`;
}

/** Returns the payload for a well-formed, correctly-signed, unexpired token; `null` otherwise. */
export async function verifyJwt(token: string, secret: string): Promise<JwtPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;

  let valid: boolean;
  try {
    const key = await hmacKey(secret);
    valid = await crypto.subtle.verify(
      'HMAC',
      key,
      b64urlDecode(signature) as BufferSource,
      encoder.encode(`${header}.${body}`) as BufferSource,
    );
  } catch {
    return null;
  }
  if (!valid) return null;

  let payload: JwtPayload;
  try {
    payload = JSON.parse(decoder.decode(b64urlDecode(body))) as JwtPayload;
  } catch {
    return null;
  }

  if (payload.typ !== 'local') return null;
  if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
  if (typeof payload.sub !== 'string' || typeof payload.uid !== 'string') return null;
  if (payload.jti !== undefined && typeof payload.jti !== 'string') return null;

  return payload;
}
