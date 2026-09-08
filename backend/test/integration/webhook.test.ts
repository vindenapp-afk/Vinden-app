import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { json } from 'express';
import { setupTestContainers } from '../setup/test-containers';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { generateId } from '../../src/lib/db/id.helper';
import crypto from 'crypto';

import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

describe('Webhook (Integration)', () => {
  let app: INestApplication;
  let containers: Awaited<ReturnType<typeof setupTestContainers>>;
  let prisma: PrismaService;

  // The part after "whsec_" must be valid base64 (svix's Webhook constructor
  // base64-decodes it), so this can't just be an arbitrary string.
  const webhookSecret = `whsec_${Buffer.from('test-secret-32-bytes-padding').toString('base64')}`;

  beforeAll(async () => {
    containers = await setupTestContainers();

    // Must come AFTER setupTestContainers — it sets a dummy webhook secret, and
    // must come BEFORE the AppModule import, which is when config is validated.
    process.env.CLERK_WEBHOOK_SECRET = webhookSecret;

    const { AppModule } = await import('../../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    app.use(
      json({
        verify: (req: import('http').IncomingMessage & { rawBody?: Buffer }, _res, buf) => {
          req.rawBody = buf;
        },
      }),
    );
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ZodValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());

    prisma = app.get(PrismaService);
    await app.init();
  }, 60000);

  afterAll(async () => {
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  const generateSvixHeaders = (payload: Record<string, unknown>): Record<string, string> => {
    const msgId = `msg_${Date.now()}`;
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const payloadString = JSON.stringify(payload);

    // Svix signs: base64(HMAC-SHA256(secret, "${msgId}.${timestamp}.${body}"))
    // Svix webhook secrets are base64-encoded after stripping the "whsec_" prefix
    const secretBytes = Buffer.from(webhookSecret.replace('whsec_', ''), 'base64');
    const toSign = `${msgId}.${timestamp}.${payloadString}`;
    const signature = crypto.createHmac('sha256', secretBytes).update(toSign).digest('base64');

    return {
      'svix-id': msgId,
      'svix-timestamp': timestamp,
      'svix-signature': `v1,${signature}`,
    };
  };

  it('should process user.created and create user in DB', async () => {
    const clerkId = `user_${generateId()}`;
    const payload = {
      data: {
        id: clerkId,
        email_addresses: [{ email_address: 'webhook@hatch.app', id: 'email_1' }],
        first_name: 'Webhook',
        last_name: 'Test',
        image_url: 'https://example.com/avatar.png',
        external_accounts: [],
      },
      object: 'event',
      type: 'user.created',
    };

    const headers = generateSvixHeaders(payload);

    await request(app.getHttpServer())
      .post('/api/v1/webhooks/clerk')
      .set('svix-id', headers['svix-id'] as string)
      .set('svix-timestamp', headers['svix-timestamp'] as string)
      .set('svix-signature', headers['svix-signature'] as string)
      .set('Content-Type', 'application/json')
      .send(payload) // supertest serializes to JSON string which will match our rawBody
      .expect(200)
      .expect({ received: true });

    // Verify DB
    const user = await prisma.user.findUnique({ where: { clerkId } });
    expect(user).not.toBeNull();
    expect(user?.primaryEmail).toBe('webhook@hatch.app');
    expect(user?.accountStatus).toBe('pending_onboarding');
  });

  it('should reject invalid signatures', async () => {
    const payload = { type: 'user.created', data: { id: '123' } };

    await request(app.getHttpServer())
      .post('/api/v1/webhooks/clerk')
      .set('svix-id', 'msg_123')
      .set('svix-timestamp', Date.now().toString())
      .set('svix-signature', 'v1,invalid_signature')
      .set('Content-Type', 'application/json')
      .send(payload)
      .expect(400); // Bad Request (invalid signature)
  });
});
