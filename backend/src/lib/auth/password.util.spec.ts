import { hashPassword, verifyPassword } from './password.util';

describe('password.util (PBKDF2-SHA256 via Web Crypto)', () => {
  it('verifies a correct password', async () => {
    const stored = await hashPassword('correct horse battery staple');
    expect(stored).toMatch(/^pbkdf2\$\d+\$[\w-]+\$[\w-]+$/);
    expect(await verifyPassword('correct horse battery staple', stored)).toBe(true);
  });

  it('rejects a wrong password', async () => {
    const stored = await hashPassword('s3cret');
    expect(await verifyPassword('S3cret', stored)).toBe(false);
    expect(await verifyPassword('', stored)).toBe(false);
  });

  it('produces a different salt each time', async () => {
    expect(await hashPassword('same')).not.toEqual(await hashPassword('same'));
  });

  it('rejects a malformed stored value', async () => {
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2$abc$salt$hash')).toBe(false);
    expect(await verifyPassword('x', 'bcrypt$10$whatever')).toBe(false);
  });

  // A script outside the app (it lived in scripts/aws, now archived) used to hash the
  // staging ADMIN_PASSWORD_HASH; its output must keep verifying here.
  // Test-only vector, never a real credential.
  it('verifies a hash produced outside the app (pbkdf2 test vector)', async () => {
    const hash = 'pbkdf2$210000$7Qmbj0Rh4Tt-bsDE68Fajg$szRzoha61Tdau1mWNENhOQl0nZ-ZUkTO9EbTYEYqaUs';
    expect(await verifyPassword('Vector-only-not-a-credential-2!', hash)).toBe(true);
    expect(await verifyPassword('Vector-only-not-a-credential-1!', hash)).toBe(false);
  });
});
