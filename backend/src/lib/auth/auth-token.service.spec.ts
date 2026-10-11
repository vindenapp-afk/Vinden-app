import { AuthTokenService } from './auth-token.service';
import { signJwt, verifyJwt } from './token.util';

const SECRET = 'test-session-secret-at-least-32-characters';

describe('AuthTokenService durable sessions', () => {
  const config = { get: jest.fn(() => SECRET) };
  let record: { id: string; userId: string; expiresAt: Date; revokedAt: Date | null } | null;
  let prisma: {
    userSession: { create: jest.Mock; findUnique: jest.Mock };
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
});
