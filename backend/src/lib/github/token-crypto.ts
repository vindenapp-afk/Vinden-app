import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * AES-256-GCM for stored GitHub tokens. Format: `v1.<iv>.<tag>.<ciphertext>`
 * (base64url). The user id is authenticated data, so a ciphertext copied onto
 * another user's row fails to decrypt instead of granting that user access.
 */
const VERSION = 'v1';

export class TokenDecryptError extends Error {
  constructor() {
    super('stored GitHub token could not be decrypted');
    this.name = 'TokenDecryptError';
  }
}

export function parseTokenKey(base64Key: string): Buffer {
  const key = Buffer.from(base64Key, 'base64');
  if (key.length !== 32) throw new Error('GITHUB_TOKEN_ENC_KEY must decode to 32 bytes');
  return key;
}

const aad = (userId: string) => Buffer.from(`github-token:${userId}`, 'utf8');

export function encryptToken(key: Buffer, userId: string, token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad(userId));
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), ciphertext]
    .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
    .join('.');
}

export function decryptToken(key: Buffer, userId: string, blob: string): string {
  const parts = blob.split('.');
  if (parts.length !== 4 || parts[0] !== VERSION) throw new TokenDecryptError();
  try {
    const [iv, tag, ciphertext] = parts.slice(1).map((p) => Buffer.from(p, 'base64url'));
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(aad(userId));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    throw new TokenDecryptError();
  }
}
