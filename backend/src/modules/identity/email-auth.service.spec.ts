import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { EmailAuthService } from './email-auth.service';
import { hashPassword } from '../../lib/auth';
import { createMockPrismaService, MockPrismaService } from '../../../test/factories/prisma-mock.factory';

describe('EmailAuthService', () => {
  let service: EmailAuthService;
  let prisma: MockPrismaService;
  const mailer = { sendOtpEmail: jest.fn().mockResolvedValue(undefined) };
  const authTokenService = { issue: jest.fn().mockResolvedValue('signed.jwt') };
  const identityService = { getRoutingDecision: jest.fn().mockResolvedValue({ route: 'onboarding' }) };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = createMockPrismaService();
    prisma.user.upsert = jest.fn().mockResolvedValue({});
    prisma.identity.upsert = jest.fn().mockResolvedValue({});
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.findFirst.mockResolvedValue(null);
    service = new EmailAuthService(
      prisma as never,
      { get: jest.fn().mockReturnValue(undefined) } as never,
      authTokenService as never,
      identityService as never,
      mailer as never,
    );
  });

  describe('register', () => {
    it('starts a sign-up and mails a code when the address is free', async () => {
      await expect(service.register({ email: ' New@Example.com ', password: 'Passw0rd!' })).resolves.toEqual({
        email: 'new@example.com',
      });
      expect(prisma.user.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ where: { authSubject: 'email_new@example.com' } }),
      );
      expect(mailer.sendOtpEmail).toHaveBeenCalledWith('new@example.com', expect.stringMatching(/^\d{6}$/));
    }, 30_000);

    it('409s when a verified account already owns the address through another login (Google)', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'u-google' });
      await expect(service.register({ email: 'pat@example.com', password: 'Passw0rd!' })).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            primaryEmail: 'pat@example.com',
            emailVerifiedAt: { not: null },
            NOT: { authSubject: 'email_pat@example.com' },
          }),
        }),
      );
      expect(prisma.user.upsert).not.toHaveBeenCalled();
      expect(mailer.sendOtpEmail).not.toHaveBeenCalled();
    });

    it('409s for an existing email account that is past verification', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'u-1', accountStatus: 'active' });
      await expect(service.register({ email: 'pat@example.com', password: 'Passw0rd!' })).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('verifyOtp', () => {
    it('verifies the account and records its email identity in the same transaction', async () => {
      const otpCodeHash = await hashPassword('123456');
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-1',
        authSubject: 'email_pat@example.com',
        primaryEmail: 'pat@example.com',
        accountStatus: 'pending_verification',
        otpCodeHash,
        otpExpiresAt: new Date(Date.now() + 60_000),
      });
      prisma.user.update.mockResolvedValue({
        id: 'u-1',
        authSubject: 'email_pat@example.com',
        primaryEmail: 'pat@example.com',
      });

      const res = await service.verifyOtp({ email: 'pat@example.com', code: '123456' });

      expect(res).toEqual({ token: 'signed.jwt', route: 'onboarding' });
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.identity.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { provider_providerSub: { provider: 'email', providerSub: 'pat@example.com' } },
          create: expect.objectContaining({ userId: 'u-1', provider: 'email', providerSub: 'pat@example.com' }),
        }),
      );
    }, 30_000);

    it('401s on a wrong code without touching identities', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-1',
        accountStatus: 'pending_verification',
        otpCodeHash: await hashPassword('123456'),
        otpExpiresAt: new Date(Date.now() + 60_000),
      });
      await expect(service.verifyOtp({ email: 'pat@example.com', code: '000000' })).rejects.toThrow(
        UnauthorizedException,
      );
      expect(prisma.identity.upsert).not.toHaveBeenCalled();
    }, 30_000);
  });
});
