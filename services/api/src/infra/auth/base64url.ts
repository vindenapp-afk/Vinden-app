/**
 * base64url helpers used by the JWT and password utilities. Built on the
 * Web-standard `btoa`/`atob` (global in Node 18+ and in Cloudflare Workers) so
 * this whole `infra/auth` folder runs unchanged on either runtime.
 */

export function b64urlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(str: string): Uint8Array<ArrayBuffer> {
  const rem = str.length % 4;
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + (rem ? '='.repeat(4 - rem) : '');
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
