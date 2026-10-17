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
        authSubject: 'email_member@example.com',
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
      authSubject: 'local_admin',
      primaryEmail: 'admin@hatch.local',
      accountStatus: 'active',
    });

    const result = await service.login({ email: 'Admin@Hatch.local ', password: 'devpass123' });

    expect(prisma.user.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { authSubject: 'local_admin' } }),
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

  describe('bootstrap admin safety', () => {
    // Public local-dev fixture (docs/DEVELOPMENT.md, scripts/stack/stack.mjs), not a credential.
    const DEV_PASSWORD = 'devpass123'; // ggignore
    const configWith = (email: string | undefined, hash: string | undefined) =>
      config.get.mockImplementation((key: string) =>
        key === 'ADMIN_EMAIL' ? email : key === 'ADMIN_PASSWORD_HASH' ? hash : undefined,
      );

    it.each([
      ['only ADMIN_EMAIL is set', 'admin@hatch.local', undefined],
      ['only ADMIN_PASSWORD_HASH is set', undefined, 'HASH'],
      ['the stored hash is malformed', 'admin@hatch.local', 'not-a-pbkdf2-hash'],
    ])('never creates the admin when %s', async (_label, email, hash) => {
      configWith(email, hash === 'HASH' ? passwordHash : hash);
      await expect(
        service.login({ email: 'admin@hatch.local', password: DEV_PASSWORD }),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.user.upsert).not.toHaveBeenCalled();
      expect(authTokenService.issue).not.toHaveBeenCalled();
    });

    it('does not touch the database on a wrong admin password', async () => {
      await expect(
        service.login({ email: 'admin@hatch.local', password: 'Wrong-pass-1!' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.user.upsert).not.toHaveBeenCalled();
    });

    it('creates the admin as an ordinary active user and never updates an existing row', async () => {
      prisma.user.upsert.mockResolvedValue({
        id: 'user-1',
        authSubject: 'local_admin',
        primaryEmail: 'admin@hatch.local',
        accountStatus: 'active',
      });
      await service.login({ email: 'admin@hatch.local', password: DEV_PASSWORD });

      const args = prisma.user.upsert.mock.calls[0][0];
      // update: {} — re-login can never rewrite, re-activate or promote the row.
      expect(args.update).toEqual({});
      // Only the fixed synthetic id: it cannot select another user's account.
      expect(args.where).toEqual({ authSubject: 'local_admin' });
      // No platform role or privilege field exists on the created user.
      expect(Object.keys(args.create).sort()).toEqual(
        [
          'accountStatus',
          'authSubject',
          'firstName',
          'id',
          'isOnboardingComplete',
          'onboardingStep',
          'primaryEmail',
          'username',
        ].sort(),
      );
    });

    it('leaves an email-signup account with the same address on its own password', async () => {
      const memberHash = await hashPassword('Member-pass-1!');
      prisma.user.findUnique.mockResolvedValue({
        id: 'member-1',
        authSubject: 'email_admin@hatch.local',
        primaryEmail: 'admin@hatch.local',
        passwordHash: memberHash,
        accountStatus: 'active',
      });

      await service.login({ email: 'admin@hatch.local', password: 'Member-pass-1!' });

      // The admin path rejected the password, so it never upserted local_admin;
      // the member's own row authenticated.
      expect(prisma.user.upsert).not.toHaveBeenCalled();
      expect(authTokenService.issue).toHaveBeenCalledWith(
        expect.objectContaining({ sub: 'email_admin@hatch.local', uid: 'member-1' }),
      );
    }, 30_000);
  });
});
