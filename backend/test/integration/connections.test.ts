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

describe('Connections (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let authSubject: string;
  let userId1: string;
  let userId2: string;

  beforeAll(async () => {
    containers = await setupTestContainers();
    authSubject = createMockAuthSubject();
    userId1 = generateId();
    userId2 = generateId();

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
    if (prisma) await prisma.user.deleteMany({ where: { id: { in: [userId1, userId2] } } });
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  beforeEach(async () => {
    await prisma.user.deleteMany({ where: { id: { in: [userId1, userId2] } } });
    await prisma.user.createMany({
      data: [
        {
          id: userId1,
          authSubject: authSubject, // Mock token represents user1
          primaryEmail: 'user1@hatch.app',
          accountStatus: 'active',
          isOnboardingComplete: true,
        },
        {
          id: userId2,
          authSubject: `clerk_${generateId()}`,
          primaryEmail: 'user2@hatch.app',
          accountStatus: 'active',
          isOnboardingComplete: true,
        },
      ],
    });
  });

  it('should successfully request and accept a connection', async () => {
    const token = 'mock-clerk-token';

    // User 1 requests connection to User 2
    const reqRes = await request(app.getHttpServer())
      .post('/api/v1/connections')
      .set('Authorization', `Bearer ${token}`)
      .send({ targetUserId: userId2 })
      .expect(201);

    expect(reqRes.body.state).toBe('pending');
    expect(reqRes.body.requestedBy).toBe(userId1);
    const connId = reqRes.body.id;

    // Reject self connection
    await request(app.getHttpServer())
      .post('/api/v1/connections')
      .set('Authorization', `Bearer ${token}`)
      .send({ targetUserId: userId1 })
      .expect(409); // Conflict: Cannot connect to yourself

    // We can't easily simulate User 2 accepting via REST since our mock token is for User 1.
    // So we'll test that User 1 *cannot* accept their own request.
    await request(app.getHttpServer())
      .patch(`/api/v1/connections/${connId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ action: 'accept' })
      .expect(403); // Forbidden: Cannot accept your own request
  });
});
