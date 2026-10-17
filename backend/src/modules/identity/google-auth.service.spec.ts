import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { GoogleAuthService } from './google-auth.service';
import { createMockPrismaService, MockPrismaService } from '../../../test/factories/prisma-mock.factory';
import * as auth from '../../lib/auth';

jest.mock('../../lib/auth', () => ({
  ...jest.requireActual('../../lib/auth'),
  verifyGoogleIdToken: jest.fn(),
}));
const verify = auth.verifyGoogleIdToken as jest.MockedFunction<typeof auth.verifyGoogleIdToken>;

const claims = (over: Partial<auth.GoogleIdClaims> = {}): auth.GoogleIdClaims => ({
  sub: 'g-123',
  email: 'Pat@Example.com',
  emailVerified: true,
  name: 'Pat Doe',
  picture: 'https://lh3.example/p.png',
  ...over,
});
const user = (over: Record<string, unknown> = {}) => ({
  id: 'u-1',
  authSubject: 'google_g-123',
  primaryEmail: 'pat@example.com',
  accountStatus: 'active',
  ...over,
});

describe('GoogleAuthService.login', () => {
  let service: GoogleAuthService;
  let prisma: MockPrismaService;
  let clientIds: string | undefined;
  const authTokenService = { issue: jest.fn().mockResolvedValue('signed.jwt') };
  const identityService = { getRoutingDecision: jest.fn().mockResolvedValue({ route: 'home' }) };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = createMockPrismaService();
    prisma.identity.findUnique = jest.fn().mockResolvedValue(null);
    prisma.identity.upsert = jest.fn().mockResolvedValue({});
    prisma.identity.create = jest.fn().mockResolvedValue({});
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.user.update.mockImplementation(async ({ data }: { data: object }) => ({ ...user(), ...data }));
    prisma.user.create.mockImplementation(async ({ data }: { data: object }) => ({ ...data }));
    clientIds = 'web-client.apps.googleusercontent.com, android-client.apps.googleusercontent.com';
    verify.mockResolvedValue(claims());
    service = new GoogleAuthService(
      prisma as never,
      { get: jest.fn((k: string) => (k === 'GOOGLE_CLIENT_ID' ? clientIds : undefined)) } as never,
      authTokenService as never,
      identityService as never,
    );
  });

  it('503s when no client id is configured', async () => {
    clientIds = ' ';
    await expect(service.login({ idToken: 't' })).rejects.toThrow(ServiceUnavailableException);
    expect(verify).not.toHaveBeenCalled();
  });

  it('accepts tokens for every configured client id (web + Android)', async () => {
    prisma.identity.findUnique.mockResolvedValue({ user: user() });
    await service.login({ idToken: 't' });
    expect(verify).toHaveBeenCalledWith('t', [
      'web-client.apps.googleusercontent.com',
      'android-client.apps.googleusercontent.com',
    ]);
  });

  it('401s on an invalid token and on an unverified Google email', async () => {
    verify.mockResolvedValueOnce(null);
    await expect(service.login({ idToken: 't' })).rejects.toThrow('Invalid Google token');
    verify.mockResolvedValueOnce(claims({ emailVerified: false }));
    await expect(service.login({ idToken: 't' })).rejects.toThrow('not verified');
  });

  it('signs in a returning user through their google identity', async () => {
    prisma.identity.findUnique.mockResolvedValue({ user: user() });
    const res = await service.login({ idToken: 't' });
    expect(res).toEqual({ token: 'signed.jwt', route: 'home' });
    expect(authTokenService.issue).toHaveBeenCalledWith({ sub: 'google_g-123', uid: 'u-1', email: 'pat@example.com' });
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('adopts a Google user created before identities were recorded', async () => {
    prisma.user.findUnique.mockResolvedValue(user());
    await service.login({ idToken: 't' });
    expect(prisma.identity.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ userId: 'u-1', provider: 'google', providerSub: 'g-123' }) }),
    );
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('links to an existing account whose email is verified, keeping its own subject', async () => {
    const owner = user({ id: 'u-email', authSubject: 'email_pat@example.com', emailVerifiedAt: new Date() });
    prisma.user.findFirst.mockResolvedValue(owner);
    await service.login({ idToken: 't' });
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ primaryEmail: 'pat@example.com', emailVerifiedAt: { not: null } }) }),
    );
    expect(prisma.identity.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ userId: 'u-email', providerSub: 'g-123' }) }),
    );
    expect(authTokenService.issue).toHaveBeenCalledWith(expect.objectContaining({ sub: 'email_pat@example.com', uid: 'u-email' }));
    expect(prisma.user.update).not.toHaveBeenCalled(); // a linked account keeps its own email/picture
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('refuses instead of creating a second account when the verified owner is suspended', async () => {
    prisma.user.findFirst.mockResolvedValue(user({ id: 'u-email', authSubject: 'email_pat@example.com', accountStatus: 'suspended' }));
    await expect(service.login({ idToken: 't' })).rejects.toThrow(UnauthorizedException);
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.identity.upsert).not.toHaveBeenCalled();
  });

  it('creates a verified user and its identity in one transaction when nothing matches', async () => {
    await service.login({ idToken: 't' });
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        authSubject: 'google_g-123',
        primaryEmail: 'pat@example.com',
        emailVerifiedAt: expect.any(Date),
        firstName: 'Pat',
        lastName: 'Doe',
        accountStatus: 'active',
      }),
    });
    expect(prisma.identity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ provider: 'google', providerSub: 'g-123', email: 'pat@example.com' }),
    });
  });

  it('401s for an identity whose account is unavailable', async () => {
    prisma.identity.findUnique.mockResolvedValue({ user: user({ accountStatus: 'suspended' }) });
    prisma.user.update.mockResolvedValue(user({ accountStatus: 'suspended' }));
    await expect(service.login({ idToken: 't' })).rejects.toThrow('Account is unavailable');
  });
});

describe('googleAudiences', () => {
  it('splits, trims and de-duplicates the configured ids', () => {
    expect(auth.googleAudiences(' a , b,,a ')).toEqual(['a', 'b']);
    expect(auth.googleAudiences(undefined)).toEqual([]);
    expect(auth.googleAudiences('')).toEqual([]);
  });
});
