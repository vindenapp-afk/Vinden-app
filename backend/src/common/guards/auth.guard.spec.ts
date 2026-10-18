import {
  ExecutionContext,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { SessionAuthGuard } from './auth.guard';

const ctx = (
  authorization?: string,
  response: { setHeader: jest.Mock } = { setHeader: jest.fn() },
) =>
  ({
    getHandler: () => 'h',
    getClass: () => 'c',
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization } }),
      getResponse: () => response,
    }),
  }) as unknown as ExecutionContext;

const make = (opts: { verify?: jest.Mock; findUnique?: jest.Mock; isPublic?: boolean }) => {
  const reflector = { getAllAndOverride: jest.fn().mockReturnValue(opts.isPublic ?? false) };
  const clerk = {
    verifySessionToken:
      opts.verify ?? jest.fn().mockResolvedValue({ sub: 'c1', email: 'a@b.c', sessionId: 's1' }),
  };
  const prisma = {
    user: {
      findUnique:
        opts.findUnique ??
        jest.fn().mockResolvedValue({
          id: 'u1',
          authSubject: 'c1',
          primaryEmail: 'a@b.c',
          accountStatus: 'active',
        }),
    },
  };
  return new SessionAuthGuard(reflector as never, clerk as never, prisma as never);
};

describe('SessionAuthGuard — failure classification', () => {
  it('authenticates a valid token', async () => {
    await expect(make({}).canActivate(ctx('Bearer t'))).resolves.toBe(true);
  });

  it('answers 401 for an invalid token', async () => {
    const guard = make({ verify: jest.fn().mockRejectedValue(new Error('bad signature')) });
    await expect(guard.canActivate(ctx('Bearer t'))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('answers 401 for a missing header', async () => {
    await expect(make({}).canActivate(ctx())).rejects.toBeInstanceOf(UnauthorizedException);
  });

  describe('REGRESSION: a dependency outage must not look like a bad credential', () => {
    const unreachable = () =>
      new Prisma.PrismaClientInitializationError("Can't reach database server", '6.0.0', 'P1001');

    it('answers 503 when the session lookup cannot reach the database', async () => {
      const guard = make({ verify: jest.fn().mockRejectedValue(unreachable()) });
      await expect(guard.canActivate(ctx('Bearer t'))).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('answers 503 when the user lookup cannot reach the database', async () => {
      const guard = make({ findUnique: jest.fn().mockRejectedValue(unreachable()) });
      await expect(guard.canActivate(ctx('Bearer t'))).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('answers 503 for a pool-timeout request error (P2024)', async () => {
      const err = new Prisma.PrismaClientKnownRequestError('pool timeout', {
        code: 'P2024',
        clientVersion: '6.0.0',
      });
      const guard = make({ findUnique: jest.fn().mockRejectedValue(err) });
      await expect(guard.canActivate(ctx('Bearer t'))).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('still answers 401 for a non-infrastructure Prisma error', async () => {
      const err = new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: '6.0.0',
      });
      const guard = make({ findUnique: jest.fn().mockRejectedValue(err) });
      await expect(guard.canActivate(ctx('Bearer t'))).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('sliding session renewal', () => {
    it('hands a renewed token back in X-Session-Token', async () => {
      const verify = jest
        .fn()
        .mockResolvedValue({
          sub: 'c1',
          email: 'a@b.c',
          sessionId: 's1',
          renewedToken: 'fresh.jwt',
        });
      const response = { setHeader: jest.fn() };

      await expect(make({ verify }).canActivate(ctx('Bearer t', response))).resolves.toBe(true);

      expect(verify).toHaveBeenCalledWith('t', { renew: true });
      expect(response.setHeader).toHaveBeenCalledWith('X-Session-Token', 'fresh.jwt');
    });

    it('sets no header when no renewal is due', async () => {
      const response = { setHeader: jest.fn() };
      await make({}).canActivate(ctx('Bearer t', response));
      expect(response.setHeader).not.toHaveBeenCalled();
    });
  });
});
