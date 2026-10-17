import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ZodValidationPipe } from 'nestjs-zod';
import { setupTestContainers } from '../setup/test-containers';
import { generateId } from '../../src/lib/db/id.helper';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import * as googleVerify from '../../src/lib/auth/google-verify.util';

// Only Google's signature check is replaced: everything else (HTTP, guards,
// rate limiter, identities table, unique constraints, sessions) is real.
jest.mock('../../src/lib/auth/google-verify.util', () => ({
  ...jest.requireActual('../../src/lib/auth/google-verify.util'),
  verifyGoogleIdToken: jest.fn(),
}));
const verify = googleVerify.verifyGoogleIdToken as jest.MockedFunction<typeof googleVerify.verifyGoogleIdToken>;

const googleClaims = (sub: string, email: string) => ({
  sub,
  email,
  emailVerified: true,
  name: 'Pat Doe',
  picture: undefined,
});

describe('Google sign-in and account linking (Integration)', () => {
  let app: INestApplication;
  let containers: Awaited<ReturnType<typeof setupTestContainers>> | undefined;
  let prisma: PrismaService;

  beforeAll(async () => {
    containers = await setupTestContainers();
    process.env.GOOGLE_CLIENT_ID = 'web.apps.googleusercontent.com,android.apps.googleusercontent.com';
    const { AppModule } = await import('../../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ZodValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    prisma = app.get(PrismaService);
    await app.init();
  }, 90_000);

  afterAll(async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  const signIn = (sub: string, email: string) => {
    verify.mockResolvedValueOnce(googleClaims(sub, email));
    return request(app.getHttpServer()).post('/api/v1/auth/google').send({ idToken: 'test-token' });
  };
  const userCount = (email: string) => prisma.user.count({ where: { primaryEmail: email } });

  it('creates a verified user and its google identity on first sign-in, then finds it by identity', async () => {
    const first = await signIn('g-new', 'new.person@gmail.test');
    expect(first.status).toBe(200);
    expect(first.body.token).toEqual(expect.any(String));

    const user = await prisma.user.findUniqueOrThrow({ where: { authSubject: 'google_g-new' } });
    expect(user.emailVerifiedAt).not.toBeNull();
    const identity = await prisma.identity.findUniqueOrThrow({
      where: { provider_providerSub: { provider: 'google', providerSub: 'g-new' } },
    });
    expect(identity.userId).toBe(user.id);

    const again = await signIn('g-new', 'new.person@gmail.test');
    expect(again.status).toBe(200);
    expect(await userCount('new.person@gmail.test')).toBe(1);
  });

  it('links Google to an existing account with the same VERIFIED email instead of creating a second one', async () => {
    const ownerId = generateId();
    await prisma.user.create({
      data: {
        id: ownerId,
        authSubject: 'email_linked@example.test',
        primaryEmail: 'linked@example.test',
        accountStatus: 'active',
        emailVerifiedAt: new Date(),
      },
    });

    const res = await signIn('g-linked', 'Linked@Example.test');
    expect(res.status).toBe(200);
    expect(await userCount('linked@example.test')).toBe(1);
    const identity = await prisma.identity.findUniqueOrThrow({
      where: { provider_providerSub: { provider: 'google', providerSub: 'g-linked' } },
    });
    expect(identity.userId).toBe(ownerId);
  });

  it('never links to an UNVERIFIED sign-up with that email', async () => {
    const pendingId = generateId();
    await prisma.user.create({
      data: {
        id: pendingId,
        authSubject: 'email_squatter@example.test',
        primaryEmail: 'squatter@example.test',
        accountStatus: 'pending_verification',
      },
    });

    const res = await signIn('g-real-owner', 'squatter@example.test');
    expect(res.status).toBe(200);
    const identity = await prisma.identity.findUniqueOrThrow({
      where: { provider_providerSub: { provider: 'google', providerSub: 'g-real-owner' } },
    });
    expect(identity.userId).not.toBe(pendingId);
  });

  it('refuses Google sign-in when the verified owner of the email is suspended (no second account)', async () => {
    await prisma.user.create({
      data: {
        id: generateId(),
        authSubject: 'email_banned@example.test',
        primaryEmail: 'banned@example.test',
        accountStatus: 'suspended',
        emailVerifiedAt: new Date(),
      },
    });

    const res = await signIn('g-banned', 'banned@example.test');
    expect(res.status).toBe(401);
    expect(await userCount('banned@example.test')).toBe(1);
    expect(
      await prisma.identity.count({ where: { provider: 'google', providerSub: 'g-banned' } }),
    ).toBe(0);
  });

  it('refuses an email/password sign-up for an address a Google account already owns (409)', async () => {
    // Created directly (as a Google sign-in would): the `auth` rate-limit class
    // is per IP and this suite has already used its budget.
    await prisma.user.create({
      data: {
        id: generateId(),
        authSubject: 'google_g-owner',
        primaryEmail: 'owned@gmail.test',
        accountStatus: 'active',
        emailVerifiedAt: new Date(),
      },
    });
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'owned@gmail.test', password: 'Passw0rd!x' });
    expect(res.status).toBe(409);
    expect(await userCount('owned@gmail.test')).toBe(1);
  });
});
