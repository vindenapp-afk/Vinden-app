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

describe('Canary (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let authSubject: string;

  beforeAll(async () => {
    containers = await setupTestContainers();
    authSubject = createMockAuthSubject();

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
    
    // Insert a test user so SessionAuthGuard can find it
    await prisma.user.create({
      data: {
        id: generateId(),
        authSubject: authSubject,
        primaryEmail: 'test@hatch.app',
        accountStatus: 'active',
        isOnboardingComplete: true,
      },
    });

    await app.init();
  }, 60000);

  afterAll(async () => {
    if (prisma) {
      await prisma.user.deleteMany({ where: { authSubject: authSubject } });
    }
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  it('full lifecycle: valid JWT -> 200, idempotency dedup', async () => {
    const token = 'mock-clerk-token';
    const idempotencyKey = generateId();

    // First request
    await request(app.getHttpServer())
      .post('/api/v1/canary')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', idempotencyKey)
      .send({ message: 'hello world' })
      .expect(200)
      .expect((res) => {
        expect(res.body.status).toBe('ok');
        expect(res.body.message).toBe('hello world');
      });

    // Second request with same idempotency key should return cached response
    await request(app.getHttpServer())
      .post('/api/v1/canary')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', idempotencyKey)
      .send({ message: 'hello world' })
      .expect(200);
  });

  it('invalid body -> 422', async () => {
    const token = 'mock-clerk-token';
    await request(app.getHttpServer())
      .post('/api/v1/canary')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: '' }) // fails zod validation
      .expect(422);
  });

  it('no auth -> 401', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/canary')
      .send({ message: 'hello' })
      .expect(401);
  });
});
