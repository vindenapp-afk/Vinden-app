import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { setupTestContainers } from '../setup/test-containers';
import { createMockSessionTokenService, createMockAuthSubject } from '../factories/token.factory';
import { generateId } from '../../src/lib/db/id.helper';
import { SessionTokenService } from '../../src/lib/auth/session-token.service';
import { PrismaService } from '../../src/lib/db/prisma.service';

import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

describe('Onboarding (Integration)', () => {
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
        primaryEmail: 'onboard@hatch.app',
        accountStatus: 'pending_onboarding',
        isOnboardingComplete: false,
        onboardingStep: 1, // Ready for profile-base
      },
    });
  });

  it('should progress through the onboarding state machine', async () => {
    const token = 'mock-clerk-token';

    // Step 1: Update Profile Base
    let res = await request(app.getHttpServer())
      .put('/api/v1/onboarding/profile-base')
      .set('Authorization', `Bearer ${token}`)
      .send({ firstName: 'Test', lastName: 'User' })
      .expect(200);

    expect(res.body.nextStep).toBe(2);

    // Step 2: Set Role
    res = await request(app.getHttpServer())
      .post('/api/v1/onboarding/role')
      .set('Authorization', `Bearer ${token}`)
      .send({
        role: 'founder',
        startupName: 'Test Startup',
        industry: 'Tech',
        stage: 'Seed',
        teamSize: '1-10',
        fundingStage: 'Pre-Seed',
      })
      .expect(201);

    expect(res.body.nextStep).toBe(3);

    // Step 3: Set Interests
    res = await request(app.getHttpServer())
      .post('/api/v1/onboarding/interests')
      .set('Authorization', `Bearer ${token}`)
      .send({ topics: ['Tech', 'AI', 'Startups'] })
      .expect(201);

    expect(res.body.nextStep).toBe(4);

    // Step 4: Set Communities
    // We need a dummy community to exist first
    const commId = generateId();
    await prisma.community.create({
      data: { id: commId, name: 'Test Comm', visibility: 'public' },
    });

    res = await request(app.getHttpServer())
      .post('/api/v1/onboarding/communities')
      .set('Authorization', `Bearer ${token}`)
      .send({ communityIds: [commId] })
      .expect(201);

    expect(res.body.nextStep).toBe(5);

    // Step 5: Complete
    res = await request(app.getHttpServer())
      .post('/api/v1/onboarding/complete')
      .set('Authorization', `Bearer ${token}`)
      .send()
      .expect(200);

    expect(res.body.nextStep).toBe('done');

    const dbUser = await prisma.user.findUnique({ where: { id: userId } });
    expect(dbUser?.isOnboardingComplete).toBe(true);
    expect(dbUser?.accountStatus).toBe('active');
  });
});
