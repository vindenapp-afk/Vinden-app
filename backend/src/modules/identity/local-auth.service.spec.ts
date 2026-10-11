import { UnauthorizedException } from '@nestjs/common';
import { LocalAuthService } from './local-auth.service';
import { hashPassword } from '../../lib/auth';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';

describe('LocalAuthService.login', () => {
  let service: LocalAuthService;
  let prisma: MockPrismaService;
  let config: { get: jest.Mock };
  let authTokenService: { issue: jest.Mock };
  let identityService: { getRoutingDecision: jest.Mock };
  let passwordHash: string;

  // PBKDF2 at 210k iterations is deliberately slow — well over Jest's 5s
  // default on a cold/loaded machine.
  beforeAll(async () => {
    passwordHash = await hashPassword('devpass123');
  }, 30_000);

  beforeEach(() => {
    prisma = createMockPrismaService();
    prisma.user.upsert = jest.fn();
    authTokenService = { issue: jest.fn().mockResolvedValue('signed.jwt.token') };
    identityService = {
      getRoutingDecision: jest.fn().mockResolvedValue({
        route: 'home',
        user: { id: 'user-1', username: null, email: 'admin@hatch.local' },
      }),
    };
    config = {
      get: jest.fn((key: string) => {
        if (key === 'ADMIN_EMAIL') return 'admin@hatch.local';
        if (key === 'ADMIN_PASSWORD_HASH') return passwordHash;
        return undefined;
      }),
    };
    service = new LocalAuthService(
      prisma as any,
      config as any,
      authTokenService as any,
      identityService as any,
    );
  });

  it('401s when no admin is configured and no email account matches', async () => {
    config.get.mockReturnValue(undefined);
    await expect(
      service.login({ email: 'admin@hatch.local', password: 'devpass123' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('401s on a wrong password', async () => {
    await expect(service.login({ email: 'admin@hatch.local', password: 'nope' })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('401s on a wrong email', async () => {
    await expect(
      service.login({ email: 'someone@else.com', password: 'devpass123' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it.each(['suspended', 'pending_deletion'])(
    'does not issue a token for a %s account',
    async (accountStatus) => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        clerkId: 'email_member@example.com',
        primaryEmail: 'member@example.com',
        passwordHash,
        accountStatus,
      });
      await expect(
        service.login({ email: 'member@example.com', password: 'devpass123' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(authTokenService.issue).not.toHaveBeenCalled();
    },
  );

  it('upserts the admin user and returns { token, route, user } on valid creds', async () => {
    prisma.user.upsert.mockResolvedValue({
      id: 'user-1',
      clerkId: 'local_admin',
      primaryEmail: 'admin@hatch.local',
      accountStatus: 'active',
    });

    const result = await service.login({ email: 'Admin@Hatch.local ', password: 'devpass123' });

    expect(prisma.user.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { clerkId: 'local_admin' } }),
    );
    expect(authTokenService.issue).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'local_admin', uid: 'user-1' }),
    );
    expect(result).toEqual({
      token: 'signed.jwt.token',
      route: 'home',
      user: { id: 'user-1', username: null, email: 'admin@hatch.local' },
    });
  });
});
