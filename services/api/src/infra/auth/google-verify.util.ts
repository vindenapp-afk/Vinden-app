/**
 * Verify a Google Sign-In **ID token** (RS256, signed by Google's rotating
 * keys) with **Web Crypto** — no `google-auth-library` / `jose`, so this runs
 * unchanged on Node 22 and Cloudflare Workers alongside the rest of `infra/auth`.
 *
 *   const claims = await verifyGoogleIdToken(idToken, googleAudiences(GOOGLE_CLIENT_ID));
 *   // claims: { sub, email, emailVerified, name?, picture? } | null
 *
 * Checks: RS256 signature against the JWKS key named by the token's `kid`,
 * `iss ∈ {accounts.google.com, https://accounts.google.com}`, `aud` ∈ the accepted
 * client ids (web, Android, iOS clients of the same project),
 * and `exp` (with a small clock-skew allowance). Returns null on any failure.
 */
import { b64urlDecode } from './base64url';

const decoder = new TextDecoder();
const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const VALID_ISS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const CLOCK_SKEW_SEC = 60;

export interface GoogleIdClaims {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
}

interface Jwk {
  kid: string;
  n: string;
  e: string;
  alg?: string;
  use?: string;
}

// Google rotates its signing keys a few times a day; cache the JWKS briefly.
let jwksCache: { keys: Jwk[]; fetchedAt: number } | null = null;
const JWKS_TTL_MS = 60 * 60 * 1000;
const JWKS_TIMEOUT_MS = 5000;
let jwksRequest: Promise<Jwk[]> | null = null;

async function getJwks(): Promise<Jwk[]> {
  if (jwksCache && Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS) return jwksCache.keys;
  if (jwksRequest) return jwksRequest;
  jwksRequest = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), JWKS_TIMEOUT_MS);
    try {
      const res = await fetch(GOOGLE_JWKS_URL, { signal: controller.signal });
      if (!res.ok) throw new Error(`Google JWKS fetch failed (${res.status})`);
      const body = (await res.json()) as { keys: Jwk[] };
      jwksCache = { keys: body.keys ?? [], fetchedAt: Date.now() };
      return jwksCache.keys;
    } finally {
      clearTimeout(timeout);
    }
  })();
  try {
    return await jwksRequest;
  } finally {
    jwksRequest = null;
  }
}

function importRsaKey(jwk: Jwk): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'jwk',
    { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
}

/**
 * The OAuth client ids whose tokens we accept. `GOOGLE_CLIENT_ID` holds one id
 * or several, comma-separated (web client first, then Android/iOS clients), so
 * adding a platform needs no new configuration key. Empty → Google sign-in off.
 */
export function googleAudiences(raw: string | undefined | null): string[] {
  return [...new Set((raw ?? '').split(',').map((s) => s.trim()).filter(Boolean))];
}

export async function verifyGoogleIdToken(
  idToken: string,
  clientIds: string | readonly string[],
): Promise<GoogleIdClaims | null> {
  const audiences = typeof clientIds === 'string' ? googleAudiences(clientIds) : clientIds;
  if (!idToken || audiences.length === 0) return null;

  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(decoder.decode(b64urlDecode(headerB64)));
    payload = JSON.parse(decoder.decode(b64urlDecode(payloadB64)));
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || !header.kid) return null;

  const jwk = (await getJwks()).find((k) => k.kid === header.kid);
  if (!jwk) return null;

  let signatureValid: boolean;
  try {
    const key = await importRsaKey(jwk);
    signatureValid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      b64urlDecode(sigB64) as BufferSource,
      new TextEncoder().encode(`${headerB64}.${payloadB64}`) as BufferSource,
    );
  } catch {
    return null;
  }
  if (!signatureValid) return null;

  const now = Math.floor(Date.now() / 1000);
  if (!VALID_ISS.has(String(payload.iss))) return null;
  if (typeof payload.aud !== 'string' || !audiences.includes(payload.aud)) return null;
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SEC < now) return null;
  if (typeof payload.sub !== 'string' || !payload.sub) return null;
  const email = typeof payload.email === 'string' ? payload.email : '';
  if (!email) return null;

  return {
    sub: payload.sub,
    email,
    emailVerified: payload.email_verified === true || payload.email_verified === 'true',
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
  };
}
