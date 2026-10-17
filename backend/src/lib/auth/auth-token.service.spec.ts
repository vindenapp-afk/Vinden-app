import { AuthTokenService } from './auth-token.service';
import { signJwt, verifyJwt } from './token.util';

const SECRET = 'test-session-secret-at-least-32-characters';

describe('AuthTokenService durable sessions', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const config = { get: jest.fn((k: string) => (k === 'SESSION_TTL_DAYS' ? 7 : SECRET)) };
  let record: { id: string; userId: string; expiresAt: Date; revokedAt: Date | null } | null;
  let prisma: {
    userSession: { create: jest.Mock; findUnique: jest.Mock; updateMany: jest.Mock };
  };
  let service: AuthTokenService;

  beforeEach(() => {
    record = null;
    prisma = {
      userSession: {
        create: jest.fn(async ({ data }) => {
          record = { ...data, revokedAt: null };
        }),
        findUnique: jest.fn(async () => record),
        // mirrors the guarded UPDATE in renewIfDue
        updateMany: jest.fn(async ({ where, data }) => {
          if (
            !record ||
            record.id !== where.id ||
            record.revokedAt !== null ||
            !(record.expiresAt < where.expiresAt.lt)
          ) {
            return { count: 0 };
          }
          record.expiresAt = data.expiresAt;
          return { count: 1 };
        }),
      },
    };
    service = new AuthTokenService(config as any, prisma as any);
  });

  it('issues a JWT backed by a durable session and rejects it after revocation', async () => {
    const token = await service.issue({ sub: 'email_member@example.com', uid: 'user-1' });
    const payload = await verifyJwt(token, SECRET);
    expect(payload?.jti).toBe(record?.id);
    expect(await service.verify(token)).toMatchObject({
      sub: 'email_member@example.com',
      uid: 'user-1',
      sessionId: record?.id,
    });
    record!.revokedAt = new Date();
    expect(await service.verify(token)).toBeNull();
  });

  it('rejects missing, expired and mismatched session records', async () => {
    const token = await service.issue({ sub: 'email_member@example.com', uid: 'user-1' });
    record!.userId = 'another-user';
    expect(await service.verify(token)).toBeNull();
    record!.userId = 'user-1';
    record!.expiresAt = new Date(0);
    expect(await service.verify(token)).toBeNull();
    record = null;
    expect(await service.verify(token)).toBeNull();
  });

  it('rejects legacy JWTs with no session id', async () => {
    const oldToken = await signJwt(
      { sub: 'email_member@example.com', uid: 'user-1' },
      SECRET,
      3600,
    );
    expect(await service.verify(oldToken)).toBeNull();
    expect(prisma.userSession.findUnique).not.toHaveBeenCalled();
  });

  describe('sliding renewal', () => {
    const issue = () => service.issue({ sub: 'email_member@example.com', uid: 'user-1' });

    it('issues a session with the configured lifetime (7 days)', async () => {
      await issue();
      const remaining = record!.expiresAt.getTime() - Date.now();
      expect(remaining).toBeGreaterThan(6.99 * DAY);
      expect(remaining).toBeLessThanOrEqual(7 * DAY);
    });

    it('does not renew while more than a quarter of the lifetime remains', async () => {
      const token = await issue();
      const claims = (await service.verify(token))!;
      expect(await service.renewIfDue(claims)).toBeNull();
      expect(prisma.userSession.updateMany).not.toHaveBeenCalled();
    });

    it('renews in the last quarter: same session id, extended server expiry, valid new token', async () => {
      const token = await issue();
      record!.expiresAt = new Date(Date.now() + 1 * DAY); // < 1.75 d left
      const claims = (await service.verify(token))!;

      // JWT iat/exp are whole seconds: renew "later" so the token must differ.
      const realNow = Date.now();
      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(realNow + 2000);
      const fresh = await service.renewIfDue(claims);
      nowSpy.mockRestore();

      expect(fresh).toEqual(expect.any(String));
      expect(fresh).not.toBe(token);
      const payload = await verifyJwt(fresh!, SECRET);
      expect(payload?.jti).toBe(record!.id); // same session: revocation still works
      expect(payload!.exp - Math.floor(Date.now() / 1000)).toBeGreaterThan(6.9 * 24 * 3600);
      expect(record!.expiresAt.getTime() - Date.now()).toBeGreaterThan(6.9 * DAY);
      expect(await service.verify(fresh!)).toMatchObject({ sessionId: record!.id });
    });

    it('never renews a revoked session', async () => {
      const token = await issue();
      record!.expiresAt = new Date(Date.now() + 1 * DAY);
      const claims = (await service.verify(token))!;
      record!.revokedAt = new Date();

      expect(await service.renewIfDue(claims)).toBeNull();
    });

    it('lets only one of two concurrent requests renew', async () => {
      const token = await issue();
      record!.expiresAt = new Date(Date.now() + 1 * DAY);
      const claims = (await service.verify(token))!;

      const [a, b] = await Promise.all([service.renewIfDue(claims), service.renewIfDue(claims)]);

      expect([a, b].filter((t) => t !== null)).toHaveLength(1);
    });

    it('does not renew twice when the second request lands a millisecond later', async () => {
      // The old guard compared against each request's own new expiry, so a
      // request 1 ms later (later newExpiry) renewed again.
      const token = await issue();
      record!.expiresAt = new Date(Date.now() + 1 * DAY);
      const claims = (await service.verify(token))!;
      const t0 = Date.now();
      const now = jest.spyOn(Date, 'now').mockReturnValue(t0);
      const first = await service.renewIfDue(claims);
      now.mockReturnValue(t0 + 1);
      const second = await service.renewIfDue(claims);
      now.mockRestore();
      expect(first).not.toBeNull();
      expect(second).toBeNull();
    });
  });
});
