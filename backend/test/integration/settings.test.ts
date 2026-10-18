import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { setupTestContainers } from '../setup/test-containers';
import { createMockSessionTokenService, createMockAuthSubject } from '../factories/token.factory';
import { generateId } from '../../src/lib/db/id.helper';
import { SessionTokenService } from '../../src/lib/auth/session-token.service';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { IdentityService } from '../../src/modules/identity';

import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

describe('Settings (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let authSubject: string;
  let userId: string;

  beforeAll(async () => {
    containers = await setupTestContainers();
    authSubject = createMockAuthSubject();
    userId = generateId();

    const { AppModule } = await import('../../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SessionTokenService)
      .useValue(createMockSessionTokenService(authSubject))
      .compile();

    app = moduleFixture.createNestApplication();
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ZodValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());

    prisma = app.get(PrismaService);
    await app.init();
  }, 60000);

  afterAll(async () => {
    if (prisma) await prisma.user.deleteMany({ where: { authSubject: authSubject } });
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  beforeEach(async () => {
    await prisma.user.deleteMany({ where: { authSubject: authSubject } });
    await prisma.user.create({
      data: {
        id: userId,
        authSubject: authSubject,
        primaryEmail: 'settings@hatch.app',
        accountStatus: 'active',
        isOnboardingComplete: true,
      },
    });
  });

  it('should update notification settings', async () => {
    const token = 'mock-clerk-token';

    const res = await request(app.getHttpServer())
      .put('/api/v1/settings/notifications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        allEnabled: true,
        newConnections: false,
      })
      .expect(200);

    expect(res.body.newConnections).toBe(false);

    // Verify DB
    const dbSettings = await prisma.userNotificationSettings.findUnique({ where: { userId } });
    expect(dbSettings?.newConnections).toBe(false);
  });

  it('serves concurrent first notification reads without duplicate rows or failures', async () => {
    const responses = await Promise.all(
      Array.from({ length: 12 }, () =>
        request(app.getHttpServer())
          .get('/api/v1/settings/notifications')
          .set('Authorization', 'Bearer mock-clerk-token'),
      ),
    );
    expect(responses.map((response) => response.status)).toEqual(Array(12).fill(200));
    expect(await prisma.userNotificationSettings.count({ where: { userId } })).toBe(1);
    expect(responses.every((response) => response.body.allEnabled === true)).toBe(true);
  });

  it('limits OTP guessing across IP addresses and normalized email variants', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/verify-otp')
        .set('X-Forwarded-For', `198.51.100.${attempt + 1}`)
        .send({ email: attempt % 2 ? 'LIMIT@hatch.app' : 'limit@hatch.app', code: '000000' })
        .expect(401);
    }
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/verify-otp')
      .set('X-Forwarded-For', '198.51.100.99')
      .send({ email: 'limit@hatch.app', code: '000000' })
      .expect(429);
    expect(response.headers['x-ratelimit-limit']).toBe('5');
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
    // The verification budget must not prevent a different recovery step.
    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .set('X-Forwarded-For', '198.51.100.99')
      .send({ email: 'limit@hatch.app' })
      .expect(404);
  });

  it('rejects a suspended account on both settings reads and writes', async () => {
    await prisma.user.update({ where: { id: userId }, data: { accountStatus: 'suspended' } });
    await request(app.getHttpServer())
      .get('/api/v1/settings/account')
      .set('Authorization', 'Bearer mock-clerk-token')
      .expect(401);
    await request(app.getHttpServer())
      .put('/api/v1/settings/account')
      .set('Authorization', 'Bearer mock-clerk-token')
      .send({ location: 'Must not persist' })
      .expect(401);
    expect((await prisma.user.findUnique({ where: { id: userId } }))?.location).toBeNull();
  });

  // ---- Account (Settings · Account screen) --------------------------------

  it('round-trips account fields and echoes the Clerk-owned email read-only', async () => {
    const token = 'mock-clerk-token';

    const before = await request(app.getHttpServer())
      .get('/api/v1/settings/account')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(before.body).toEqual({
      email: 'settings@hatch.app',
      mobile: null,
      countryCode: null,
      displayLanguage: null,
      location: null,
    });

    await request(app.getHttpServer())
      .put('/api/v1/settings/account')
      .set('Authorization', `Bearer ${token}`)
      .send({ mobile: '9876543210', countryCode: '+91', location: 'Mumbai' })
      .expect(200);

    const after = await request(app.getHttpServer())
      .get('/api/v1/settings/account')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(after.body.mobile).toBe('9876543210');
    expect(after.body.countryCode).toBe('+91');
    expect(after.body.location).toBe('Mumbai');
    // Email is never writable here.
    expect(after.body.email).toBe('settings@hatch.app');
  });

  // ---- Privacy & Visibility -----------------------------------------------

  it('returns privacy defaults before any row exists, then persists a partial update', async () => {
    const token = 'mock-clerk-token';

    const before = await request(app.getHttpServer())
      .get('/api/v1/settings/privacy')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(before.body.showOnProfile).toEqual({
      email: false,
      phone: false,
      location: true,
      school: true,
      companies: true,
    });
    expect(before.body.contactVisibility).toBe('connections');
    // A pure read must not materialise a row.
    expect(await prisma.userPrivacySettings.findUnique({ where: { userId } })).toBeNull();

    await request(app.getHttpServer())
      .put('/api/v1/settings/privacy')
      .set('Authorization', `Bearer ${token}`)
      .send({ showOnProfile: { location: false }, postsVisibility: 'connections' })
      .expect(200);

    const after = await request(app.getHttpServer())
      .get('/api/v1/settings/privacy')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(after.body.showOnProfile.location).toBe(false);
    // Untouched toggles keep their defaults rather than being clobbered.
    expect(after.body.showOnProfile.school).toBe(true);
    expect(after.body.postsVisibility).toBe('connections');
  });

  it('rejects an unknown visibility value', async () => {
    await request(app.getHttpServer())
      .put('/api/v1/settings/privacy')
      .set('Authorization', 'Bearer mock-clerk-token')
      .send({ postsVisibility: 'nobody-at-all' })
      .expect(422);
  });

  // ---- Interests + journey (Settings · Communities & Feed) ----------------

  it('REPLACES the interest set so deselection actually removes topics', async () => {
    const token = 'mock-clerk-token';

    await request(app.getHttpServer())
      .put('/api/v1/settings/interests')
      .set('Authorization', `Bearer ${token}`)
      .send({ topics: ['Startups', 'AI/ML', 'Marketing'] })
      .expect(200);

    // The screen sends the full remaining selection after deselecting a chip.
    await request(app.getHttpServer())
      .put('/api/v1/settings/interests')
      .set('Authorization', `Bearer ${token}`)
      .send({ topics: ['Startups', 'AI/ML'] })
      .expect(200);

    const res = await request(app.getHttpServer())
      .get('/api/v1/settings/interests')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.topics.sort()).toEqual(['AI/ML', 'Startups']);
    expect(res.body.topics).not.toContain('Marketing');
  });

  it('accepts an empty topics array as a full clear', async () => {
    const token = 'mock-clerk-token';

    await request(app.getHttpServer())
      .put('/api/v1/settings/interests')
      .set('Authorization', `Bearer ${token}`)
      .send({ topics: ['Startups'] })
      .expect(200);

    await request(app.getHttpServer())
      .put('/api/v1/settings/interests')
      .set('Authorization', `Bearer ${token}`)
      .send({ topics: [] })
      .expect(200);

    const res = await request(app.getHttpServer())
      .get('/api/v1/settings/interests')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.topics).toEqual([]);
  });

  it('persists the journey point and returns it alongside interests', async () => {
    const token = 'mock-clerk-token';

    await request(app.getHttpServer())
      .put('/api/v1/settings/journey')
      .set('Authorization', `Bearer ${token}`)
      .send({ journeyPoint: 'Founder' })
      .expect(200);

    const res = await request(app.getHttpServer())
      .get('/api/v1/settings/interests')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.journeyPoint).toBe('Founder');
  });

  // ---- Blocked users -------------------------------------------------------

  it('lists users the caller blocked, and drops them once unblocked', async () => {
    const token = 'mock-clerk-token';
    const blockedId = generateId();
    await prisma.user.create({
      data: {
        id: blockedId,
        authSubject: createMockAuthSubject(),
        primaryEmail: 'blocked@hatch.app',
        firstName: 'Blocked',
        lastName: 'Person',
        headline: 'Spammer',
        accountStatus: 'active',
        isOnboardingComplete: true,
      },
    });

    await request(app.getHttpServer())
      .post(`/api/v1/users/${blockedId}/block`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    const listed = await request(app.getHttpServer())
      .get('/api/v1/settings/blocked')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.items[0]).toMatchObject({
      userId: blockedId,
      name: 'Blocked Person',
      headline: 'Spammer',
    });

    await request(app.getHttpServer())
      .delete(`/api/v1/users/${blockedId}/block`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const after = await request(app.getHttpServer())
      .get('/api/v1/settings/blocked')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(after.body.items).toEqual([]);

    await prisma.user.deleteMany({ where: { id: blockedId } });
  });

  it('should request account deletion and cancel it', async () => {
    const token = 'mock-clerk-token';

    // Request deletion
    await request(app.getHttpServer())
      .post('/api/v1/settings/account/delete')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    let user = await prisma.user.findUnique({ where: { id: userId } });
    expect(user?.accountStatus).toBe('pending_deletion');
    expect(user?.deletedAt).not.toBeNull();

    // Cancel deletion
    await request(app.getHttpServer())
      .post('/api/v1/settings/account/delete/cancel')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    user = await prisma.user.findUnique({ where: { id: userId } });
    expect(user?.accountStatus).toBe('active');
    expect(user?.deletedAt).toBeNull();
  });

  it('does not purge during the grace period, then lets only purge or cancellation win', async () => {
    const token = 'mock-clerk-token';
    const identity = app.get(IdentityService);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: 'disposable-test-hash', mobile: '1234567890' },
    });
    await request(app.getHttpServer())
      .post('/api/v1/settings/account/delete')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    expect(await identity.purgeAccount(userId)).toEqual({ purged: false });
    expect((await prisma.user.findUnique({ where: { id: userId } }))?.accountStatus).toBe(
      'pending_deletion',
    );

    await prisma.user.update({
      where: { id: userId },
      data: { deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) },
    });
    const [purge, cancel] = await Promise.all([
      identity.purgeAccount(userId),
      request(app.getHttpServer())
        .post('/api/v1/settings/account/delete/cancel')
        .set('Authorization', `Bearer ${token}`),
    ]);
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (purge.purged) {
      expect(cancel.status).toBe(409);
      expect(user?.accountStatus).toBe('deleted');
      expect(user?.authSubject).toBe(`deleted_${userId}`);
      expect(user?.passwordHash).toBeNull();
      expect(user?.mobile).toBeNull();
      expect(await identity.purgeAccount(userId)).toEqual({ purged: false });
    } else {
      expect(cancel.status).toBe(201);
      expect(user?.accountStatus).toBe('active');
      expect(user?.passwordHash).toBe('disposable-test-hash');
      expect(user?.deletedAt).toBeNull();
    }
  });
});
