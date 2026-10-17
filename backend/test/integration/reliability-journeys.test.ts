import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';
import {
  S3Client,
  CreateBucketCommand,
  GetObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { Queue } from 'bullmq';
import { io } from 'socket.io-client';
import { createServer, Server } from 'node:http';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium, Browser, Page } from 'playwright';
import { ZodValidationPipe } from 'nestjs-zod';
import { getQueueToken } from '@nestjs/bullmq';
import { EventOutbox } from '../../src/lib/queue/event-outbox.service';
import { QUEUES } from '../../src/lib/queue/queues';
import { createDomainEvent } from '../../src/lib/domain';
import { setupTestContainers } from '../setup/test-containers';
import { MailerService } from '../../src/lib/mail';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { generateId } from '../../src/lib/db/id.helper';
import { IdentityService } from '../../src/modules/identity';
import { CACHE_REDIS } from '../../src/lib/redis/redis.provider';
import Redis from 'ioredis';

// Real JWT, real SQL/queues/storage. Only email delivery is intercepted, locally.
describe('Reliability journeys (isolated real services)', () => {
  let app: INestApplication;
  let containers: Awaited<ReturnType<typeof setupTestContainers>>;
  let storage: StartedTestContainer;
  let s3: S3Client;
  let prisma: PrismaService;
  let apiUrl: string;
  let web: Server;
  let webUrl: string;
  let browser: Browser;
  let actors: { token: string; user: { id: string; username: string } }[];
  let postId: string;
  let mediaKey: string;
  const codes = new Map<string, string>();
  const password = 'Stability-Test123!';
  const root = path.resolve(__dirname, '../../..');
  const mailer = {
    sendOtpEmail: jest.fn(async (email: string, code: string) => {
      codes.set(email, code);
    }),
  };
  const call = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    endpoint: string,
    token?: string,
  ) => {
    const req = request(app.getHttpServer())[method]('/api/v1' + endpoint);
    return token ? req.set('Authorization', 'Bearer ' + token) : req;
  };
  async function boot() {
    const { AppModule } = await import('../../src/app.module');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailerService)
      .useValue(mailer)
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ZodValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    app.enableCors();
    await app.listen(0, '127.0.0.1');
    apiUrl = await app.getUrl();
    prisma = app.get(PrismaService);
  }
  async function signup(name: string) {
    // Fixture provisioning shares one loopback IP across many unrelated users.
    // Clear its auth budgets only in this suite's disposable cache; the actual
    // register/OTP endpoints and production guards still run for every account.
    const redis = app.get<Redis>(CACHE_REDIS);
    const keys = await redis.keys('ratelimit:auth:*');
    if (keys.length) await redis.del(...keys);
    const email = name.toLowerCase() + '@journey.test';
    await call('post', '/auth/register').send({ email, password }).expect(200);
    const session = await call('post', '/auth/verify-otp')
      .send({ email, code: codes.get(email) })
      .expect(200);
    const token = session.body.token as string;
    await call('put', '/onboarding/profile-base', token)
      .send({ firstName: name, lastName: 'Tester' })
      .expect(200);
    await call('post', '/onboarding/interests', token).send({ skipped: true });
    await call('post', '/onboarding/complete', token).expect(200);
    const me = await call('get', '/auth/me', token).expect(200);
    return { token, user: me.body.user };
  }
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LINK_PREVIEW_ENABLED = 'false';
    process.env.OTEL_SDK_DISABLED = 'true';
    containers = await setupTestContainers();
    storage = await new GenericContainer('ghcr.io/coollabsio/minio:RELEASE.2025-10-15T17-29-55Z')
      .withEnvironment({ MINIO_ROOT_USER: 'hatch-test', MINIO_ROOT_PASSWORD: 'hatch-test-secret' })
      .withCommand(['server', '/data'])
      .withExposedPorts(9000)
      .withWaitStrategy(Wait.forHttp('/minio/health/ready', 9000))
      .start();
    process.env.S3_ENDPOINT = `http://${storage.getHost()}:${storage.getMappedPort(9000)}`;
    process.env.S3_ACCESS_KEY_ID = 'hatch-test';
    process.env.S3_SECRET_ACCESS_KEY = 'hatch-test-secret';
    process.env.CLOUDFRONT_DOMAIN = '';
    s3 = new S3Client({
      endpoint: process.env.S3_ENDPOINT,
      region: 'ap-south-1',
      forcePathStyle: true,
      credentials: { accessKeyId: 'hatch-test', secretAccessKey: 'hatch-test-secret' },
    });
    await s3.send(new CreateBucketCommand({ Bucket: 'test-bucket' }));
    await boot();
    actors = [await signup('Alpha'), await signup('Beta')];
  }, 120000);
  afterAll(async () => {
    if (browser) await browser.close();
    if (web) await new Promise<void>((resolve) => web.close(() => resolve()));
    if (app) await app.close();
    if (s3) s3.destroy();
    if (storage) await storage.stop();
    if (containers)
      await Promise.all([
        containers.pg.stop(),
        containers.redisCache.stop(),
        containers.redisQueue.stop(),
      ]);
  });

  it('creates two genuine sessions, edits profile, posts once, and enforces ownership', async () => {
    const [a, b] = actors;
    await call('patch', '/profiles/me', a.token)
      .send({ headline: 'Reliability engineer', aboutMe: 'Persisted profile' })
      .expect(200);
    const profile = await call('get', '/profiles/' + a.user.username, b.token).expect(200);
    expect(profile.body.user.aboutMe).toBe('Persisted profile');
    const key = generateId();
    const payload = {
      postType: 'text',
      contentText: 'A real isolated journey post',
      visibility: 'everyone',
    };
    const create = () => call('post', '/posts', a.token).set('Idempotency-Key', key).send(payload);
    const responses = await Promise.all([create(), create()]);
    expect(responses.map((r) => r.status).sort()).toEqual(expect.arrayContaining([201]));
    expect(responses.every((r) => [201, 409].includes(r.status))).toBe(true);
    postId = responses.find((r) => r.status === 201)!.body.id;
    const replay = await create().expect(201);
    expect(replay.body.id).toBe(postId);
    await call('post', '/posts', a.token)
      .set('Idempotency-Key', key)
      .send({ ...payload, contentText: 'Changed' })
      .expect(409);
    const other = await call('post', '/posts', b.token)
      .set('Idempotency-Key', key)
      .send(payload)
      .expect(201);
    expect(other.body.id).not.toBe(postId);
    expect(
      await prisma.post.count({ where: { authorId: a.user.id, contentText: payload.contentText } }),
    ).toBe(1);
    const feed = await call('get', '/feed/home', b.token).expect(200);
    expect(feed.body.items.some((p: { id: string }) => p.id === postId)).toBe(true);
    const denied = await call('delete', '/posts/' + postId, b.token);
    expect([403, 404]).toContain(denied.status);
  });

  it('preserves uploaded bytes and allows completion retry without another upload', async () => {
    const [a, b] = actors;
    const bytes = Buffer.from('isolated-upload-content');
    const presign = await call('post', '/media/presign', a.token)
      .send({ kind: 'avatar', contentType: 'image/png', byteSize: bytes.length })
      .expect(201);
    const wrongOwner = await call('post', '/media/' + presign.body.mediaId + '/complete', b.token);
    expect([400, 403]).toContain(wrongOwner.status);
    await call('post', '/media/' + presign.body.mediaId + '/complete', a.token).expect(400);
    const uploaded = await fetch(presign.body.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: bytes,
    });
    expect(uploaded.ok).toBe(true);
    await call('post', '/media/' + presign.body.mediaId + '/complete', a.token).expect(200);
    await call('post', '/media/' + presign.body.mediaId + '/complete', a.token).expect(200);
    const media = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: presign.body.mediaId },
    });
    mediaKey = media.storageKey;
    const object = await s3.send(new GetObjectCommand({ Bucket: 'test-bucket', Key: mediaKey }));
    expect(Buffer.from(await object.Body!.transformToByteArray())).toEqual(bytes);
  });

  it('reconciles message history after a genuine socket disconnect/reconnect', async () => {
    const [a, b] = actors;
    const conversation = await call('post', '/conversations', a.token)
      .send({ type: 'direct', targetUserId: b.user.id })
      .expect(201);
    const id =
      conversation.body.conversationId ||
      conversation.body.conversation?.id ||
      conversation.body.id;
    expect(id).toBeTruthy();
    const socket = io(apiUrl, {
      auth: { token: b.token },
      transports: ['websocket'],
      reconnection: false,
    });
    try {
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
      });
      socket.disconnect();
      const body = {
        contentType: 'text',
        contentBody: 'Message while offline',
        clientGeneratedNonce: 'recovery-message-1',
      };
      const first = await call('post', `/conversations/${id}/messages`, a.token)
        .send(body)
        .expect(201);
      const repeat = await call('post', `/conversations/${id}/messages`, a.token)
        .send(body)
        .expect(201);
      expect(repeat.body.message?.id || repeat.body.id).toBe(
        first.body.message?.id || first.body.id,
      );
      await containers.redisCache.exec(['redis-cli', 'FLUSHALL']);
      const unread = await call('get', '/conversations/unread-counts', b.token).expect(200);
      expect(unread.body.conversations[id]).toBe(1);
      socket.connect();
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
      });
      const history = await call('get', `/conversations/${id}/messages`, b.token).expect(200);
      expect(
        history.body.messages.filter(
          (m: { contentBody: string }) => m.contentBody === body.contentBody,
        ),
      ).toHaveLength(1);
    } finally {
      socket.disconnect();
    }
  }, 30000);

  it('runs two complete Expo-web signup → onboarding → profile → posting journeys', async () => {
    const exportRoot = path.resolve(
      root,
      process.env.HATCH_E2E_WEB_DIR || '.local/reliability/web',
    );
    if (!existsSync(path.join(exportRoot, 'index.html')))
      throw new Error(
        'Export the current Expo web candidate and set HATCH_E2E_WEB_DIR (see docs/DEVELOPMENT.md).',
      );
    web = createServer((req, res) => {
      const name = path.resolve(
        exportRoot,
        '.' + new URL(req.url || '/', 'http://localhost').pathname,
      );
      const file =
        name.startsWith(exportRoot + path.sep) && existsSync(name) && path.extname(name)
          ? name
          : path.join(exportRoot, 'index.html');
      res.setHeader(
        'Content-Type',
        (
          {
            '.js': 'application/javascript',
            '.html': 'text/html',
            '.png': 'image/png',
            '.ttf': 'font/ttf',
          } as Record<string, string>
        )[path.extname(file)] || 'application/octet-stream',
      );
      res.end(readFileSync(file));
    });
    await new Promise<void>((resolve) => web.listen(0, '127.0.0.1', resolve));
    webUrl = `http://127.0.0.1:${(web.address() as { port: number }).port}`;
    browser = await chromium.launch({ headless: true });
    for (const name of ['Gamma', 'Delta']) {
      const context = await browser.newContext({ viewport: { width: 393, height: 852 } });
      const page = await context.newPage();
      const errors: string[] = [];
      let closing = false;
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/socket.io/**', (route) => route.abort());
      // Redirect transport only; every API response comes from the real isolated server.
      await page.route('**/api/v1/**', async (route) => {
        try {
          const url = new URL(route.request().url());
          const response = await route.fetch({ url: apiUrl + url.pathname + url.search });
          await route.fulfill({ response });
        } catch (error) {
          // Playwright's raw transport error includes Authorization headers.
          // Keep failures visible without copying tokens into CI artifacts.
          if (!closing) errors.push('API transport failure: ' + (error as Error).name);
          await route.abort().catch(() => undefined);
        }
      });
      try {
        await browserSignup(page, name);
        expect(errors).toEqual([]);
      } catch (error) {
        console.error(
          'Browser journey failure',
          name,
          page.url(),
          await page.locator('body').innerText(),
          errors,
        );
        await page.screenshot({
          path: path.join(root, '.local/reliability/journey-' + name + '.png'),
        });
        throw error;
      } finally {
        // Header-count requests can still be in flight when the last UI
        // assertion passes. Only teardown cancellation is ignored; transport
        // failures during the actual journey remain assertion failures.
        closing = true;
        await page.unrouteAll({ behavior: 'ignoreErrors' });
        await context.close();
      }
    }
  }, 120000);

  async function browserSignup(page: Page, name: string) {
    const email = name.toLowerCase() + '@browser.test';
    await page.goto(webUrl + '/create-account?email=' + encodeURIComponent(email));
    await page.getByPlaceholder('Enter password', { exact: true }).fill(password);
    await page.getByPlaceholder('Confirm password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Create Password', exact: true }).click();
    await page.getByPlaceholder('0').first().waitFor();
    const code = codes.get(email)!;
    expect(code).toHaveLength(6);
    for (let i = 0; i < 6; i++) await page.getByPlaceholder('0').nth(i).fill(code[i]);
    await page.getByRole('button', { name: 'Let’s Get Started', exact: true }).click();
    await page.getByRole('textbox', { name: 'First name', exact: true }).fill(name);
    await page.getByRole('textbox', { name: 'Last name', exact: true }).fill('Tester');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page
      .getByRole('button', { name: /^Avatar / })
      .first()
      .click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Student', exact: true }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    for (let i = 0; i < 3; i++) await page.getByText('Skip', { exact: true }).click();
    await page.getByRole('button', { name: 'Let’s start', exact: true }).click();
    await page.getByRole('button', { name: 'Filter feed', exact: true }).waitFor();
    await page.goto(webUrl + '/profile/edit');
    await page
      .getByRole('textbox', { name: 'Bio', exact: true })
      .fill(name + ' reliability profile');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.goto(webUrl + '/posts/new');
    await page
      .getByRole('textbox', { name: 'Post text', exact: true })
      .fill(name + ' browser journey post');
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    await page.getByRole('button', { name: 'Filter feed', exact: true }).waitFor();
    await page.reload();
    await page
      .getByText(name + ' browser journey post', { exact: true })
      .first()
      .waitFor();
    const actor = await prisma.user.findFirstOrThrow({ where: { primaryEmail: email } });
    expect(actor.headline).toBe(name + ' reliability profile');
    expect(actor.isOnboardingComplete).toBe(true);
    expect(
      await prisma.post.count({
        where: { authorId: actor.id, contentText: name + ' browser journey post' },
      }),
    ).toBe(1);
    const created = await prisma.post.findFirstOrThrow({
      where: { authorId: actor.id, contentText: name + ' browser journey post' },
    });
    await page.goto(webUrl + '/posts/' + created.id + '/edit');
    const editor = page.getByRole('textbox', { name: 'Edit post text', exact: true });
    await editor.fill('');
    expect(
      await page.getByRole('button', { name: 'Save', exact: true }).getAttribute('aria-disabled'),
    ).toBe('true');
    await editor.fill(name + ' edited persisted post');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.goto(webUrl + '/home');
    await page
      .getByText(name + ' edited persisted post', { exact: true })
      .first()
      .waitFor();
    await page.reload();
    await page
      .getByText(name + ' edited persisted post', { exact: true })
      .first()
      .waitFor();
    expect((await prisma.post.findUniqueOrThrow({ where: { id: created.id } })).contentText).toBe(
      name + ' edited persisted post',
    );
    await page.goto(webUrl + '/posts/' + created.id);
    await page.getByRole('button', { name: 'More options', exact: true }).click();
    await page.getByRole('button', { name: 'Delete post', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(
      (await prisma.post.findUniqueOrThrow({ where: { id: created.id } })).deletedAt,
    ).toBeNull();
    await page.getByRole('button', { name: 'More options', exact: true }).click();
    await page.getByRole('button', { name: 'Delete post', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
    await page.getByRole('button', { name: 'Filter feed', exact: true }).waitFor();
    expect(
      (await prisma.post.findUniqueOrThrow({ where: { id: created.id } })).deletedAt,
    ).not.toBeNull();
    await page.reload();
    await page.getByRole('button', { name: 'Filter feed', exact: true }).waitFor();
    expect(await page.getByText(name + ' edited persisted post', { exact: true }).count()).toBe(0);
  }

  it('survives API restart and replays durable responses after cache eviction', async () => {
    const a = actors[0];
    const key = 'restart-' + generateId();
    const payload = { postType: 'text', contentText: 'Restart durable write' };
    const first = await call('post', '/posts', a.token)
      .set('Idempotency-Key', key)
      .send(payload)
      .expect(201);
    const domainQueue = app.get<Queue>(getQueueToken(QUEUES.DOMAIN_EVENTS));
    const enqueue = jest
      .spyOn(domainQueue, 'add')
      .mockRejectedValue(new Error('isolated queue outage'));
    const deferred = await call('post', '/posts', a.token)
      .send({ postType: 'text', contentText: 'Durable event during queue outage' })
      .expect(201);
    const pending = await prisma.$queryRaw<
      { id: string }[]
    >`SELECT id FROM domain_event_outbox WHERE event->>'entity_id' = ${deferred.body.id} AND delivered_at IS NULL`;
    expect(pending).toHaveLength(1);
    // The event and post roll back together if the transaction cannot record it.
    const outbox = app.get(EventOutbox);
    const recording = jest
      .spyOn(outbox, 'record')
      .mockRejectedValueOnce(new Error('isolated journal failure'));
    await call('post', '/posts', a.token)
      .send({ postType: 'text', contentText: 'Must roll back with event' })
      .expect(500);
    expect(await prisma.post.count({ where: { contentText: 'Must roll back with event' } })).toBe(
      0,
    );
    recording.mockRestore();
    await expect(
      prisma.$transaction(async (tx) => {
        await outbox.record(
          tx,
          createDomainEvent('sample.test_event', 'sample', generateId(), null, {}),
        );
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    // Model a process dying after the business commit but before its response
    // was recorded. Persist exactly the reservation an actual request claims.
    const uncertainKey = 'crash-' + generateId();
    const crashText = 'Committed before the response was recorded';
    const sha = (value: string) => createHash('sha256').update(value).digest('hex');
    await prisma.idempotencyRecord.create({
      data: {
        id: sha(JSON.stringify([a.user.id, 'POST', '/api/v1/posts', uncertainKey])),
        fingerprint: sha(JSON.stringify({ contentText: crashText, postType: 'text' })),
        expiresAt: new Date(0),
      },
    });
    await prisma.post.create({
      data: {
        id: generateId(),
        authorId: a.user.id,
        postType: 'text',
        status: 'published',
        contentText: crashText,
      },
    });
    await app.close();
    enqueue.mockRestore();
    await containers.redisCache.exec(['redis-cli', 'FLUSHALL']);
    await boot();
    await app.get(EventOutbox).flush();
    const recovered = await prisma.$queryRaw<
      { delivered_at: Date | null }[]
    >`SELECT delivered_at FROM domain_event_outbox WHERE id = ${pending[0].id}::text`;
    expect(recovered[0].delivered_at).not.toBeNull();
    expect(
      await app.get<Queue>(getQueueToken(QUEUES.DOMAIN_EVENTS)).getJob(pending[0].id),
    ).toBeTruthy();
    const replay = await call('post', '/posts', a.token)
      .set('Idempotency-Key', key)
      .send(payload)
      .expect(201);
    expect(replay.body.id).toBe(first.body.id);
    await call('post', '/posts', a.token)
      .set('Idempotency-Key', uncertainKey)
      .send({ postType: 'text', contentText: crashText })
      .expect(409);
    expect(
      await prisma.post.count({ where: { authorId: a.user.id, contentText: crashText } }),
    ).toBe(1);
  }, 30000);

  it('restores SQL data into another database and verifies backed-up object bytes', async () => {
    const before = {
      users: await prisma.user.count(),
      posts: await prisma.post.count(),
      messages: await prisma.message.count(),
      operations: await prisma.idempotencyRecord.count(),
      outbox: await prisma.domainEventOutbox.count(),
    };
    expect(
      (
        await containers.pg.exec([
          'pg_dump',
          '-U',
          'hatch',
          '-d',
          'hatch_test',
          '-Fc',
          '-f',
          '/tmp/hatch-recovery.dump',
        ])
      ).exitCode,
    ).toBe(0);
    expect((await containers.pg.exec(['createdb', '-U', 'hatch', 'hatch_restore'])).exitCode).toBe(
      0,
    );
    expect(
      (
        await containers.pg.exec([
          'pg_restore',
          '--exit-on-error',
          '-U',
          'hatch',
          '-d',
          'hatch_restore',
          '/tmp/hatch-recovery.dump',
        ])
      ).exitCode,
    ).toBe(0);
    const restored = await containers.pg.exec([
      'psql',
      '-U',
      'hatch',
      '-d',
      'hatch_restore',
      '-tAc',
      'SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM posts), (SELECT count(*) FROM messages), (SELECT count(*) FROM idempotency_records), (SELECT count(*) FROM domain_event_outbox)',
    ]);
    expect(restored.output.trim()).toBe(
      [before.users, before.posts, before.messages, before.operations, before.outbox].join('|'),
    );
    const data = await s3.send(new GetObjectCommand({ Bucket: 'test-bucket', Key: mediaKey }));
    const bytes = await data.Body!.transformToByteArray();
    await s3.send(new CreateBucketCommand({ Bucket: 'restore-bucket' }));
    await s3.send(new PutObjectCommand({ Bucket: 'restore-bucket', Key: mediaKey, Body: bytes }));
    const restoredObject = await s3.send(
      new GetObjectCommand({ Bucket: 'restore-bucket', Key: mediaKey }),
    );
    expect(await restoredObject.Body!.transformToByteArray()).toEqual(bytes);
  }, 30000);

  it('preserves a queued job through Redis restart and measures a bounded API smoke load', async () => {
    const recoveryRedis = await new GenericContainer('redis:7-alpine')
      .withExposedPorts(6379)
      .withCommand([
        'redis-server',
        '--maxmemory-policy',
        'noeviction',
        '--appendonly',
        'yes',
        '--appendfsync',
        'always',
      ])
      .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
      .start();
    const connection = {
      host: recoveryRedis.getHost(),
      port: recoveryRedis.getMappedPort(6379),
    };
    let queue = new Queue('reliability-restart', { connection });
    await queue.add('recover', { id: 'durable-job' }, { jobId: 'durable-job', delay: 120000 });
    await queue.close();
    await recoveryRedis.restart();
    connection.port = recoveryRedis.getMappedPort(6379);
    queue = new Queue('reliability-restart', { connection });
    try {
      expect((await queue.getJob('durable-job'))?.data).toEqual({ id: 'durable-job' });
    } finally {
      await queue.close();
      await recoveryRedis.stop();
    }
    const times: number[] = [];
    const start = Date.now();
    for (let batch = 0; batch < 10; batch++)
      await Promise.all(
        Array.from({ length: 5 }, async () => {
          const begun = Date.now();
          await call('get', '/feed/home', actors[0].token).expect(200);
          times.push(Date.now() - begun);
        }),
      );
    times.sort((a, b) => a - b);
    const p95 = times[Math.ceil(times.length * 0.95) - 1];
    writeFileSync(
      path.join(root, '.local/reliability/performance-smoke.json'),
      JSON.stringify(
        {
          measuredAt: new Date().toISOString(),
          smokeRequests: times.length,
          concurrency: 5,
          p95Ms: p95,
          totalMs: Date.now() - start,
          limitMs: 5000,
          scope: 'Isolated small-data regression smoke; not production capacity or SLO acceptance',
        },
        null,
        2,
      ),
    );
    console.log(
      JSON.stringify({
        smokeRequests: times.length,
        concurrency: 5,
        p95Ms: p95,
        totalMs: Date.now() - start,
      }),
    );
    expect(p95).toBeLessThan(5000); // Regression smoke, not a production capacity/SLO claim.
  }, 120000);

  const soak = process.env.RUN_RELIABILITY_SOAK === 'true' ? it : it.skip;
  soak(
    'runs a paced multi-endpoint soak with isolated accounts and 1000 posts',
    async () => {
      const seconds = Number(process.env.RELIABILITY_SOAK_SECONDS || 60);
      expect(Number.isFinite(seconds) && seconds >= 30 && seconds <= 600).toBe(true);
      const users: Awaited<ReturnType<typeof signup>>[] = [];
      for (let i = 0; i < 10; i++) users.push(await signup('Load' + String.fromCharCode(65 + i)));
      await prisma.post.createMany({
        data: Array.from({ length: 1000 }, (_, i) => ({
          id: generateId(),
          authorId: users[i % users.length].user.id,
          postType: 'text',
          status: 'published',
          contentText: 'Isolated load fixture ' + i,
        })),
      });
      const metrics: Record<string, { durations: number[]; errors: number }> = {};
      const memory = [{ elapsedMs: 0, ...process.memoryUsage() }];
      const started = Date.now();
      const sampler = setInterval(
        () => memory.push({ elapsedMs: Date.now() - started, ...process.memoryUsage() }),
        5000,
      );
      try {
        await Promise.all(
          users.map(async (actor) => {
            const endpoints = [
              '/feed/home?limit=20',
              '/works/feed?scope=discover&sort=recommended&limit=20',
              '/notifications?limit=20',
              '/connections?limit=20',
              '/jobs?limit=20',
              '/profiles/' + actor.user.username,
            ];
            while (Date.now() - started < seconds * 1000) {
              const iteration = Date.now();
              for (const endpoint of endpoints) {
                const name = endpoint.split('?')[0].replace(actor.user.username, ':username');
                const metric = (metrics[name] ??= { durations: [], errors: 0 });
                const begun = Date.now();
                try {
                  const response = await call('get', endpoint, actor.token);
                  if (response.status !== 200) metric.errors++;
                } catch {
                  metric.errors++;
                }
                metric.durations.push(Date.now() - begun);
              }
              const pause = 6000 - (Date.now() - iteration);
              if (pause > 0) await new Promise((resolve) => setTimeout(resolve, pause));
            }
          }),
        );
      } finally {
        clearInterval(sampler);
      }
      const results = Object.fromEntries(
        Object.entries(metrics).map(([name, metric]) => {
          metric.durations.sort((a, b) => a - b);
          return [
            name,
            {
              requests: metric.durations.length,
              errors: metric.errors,
              p95Ms: metric.durations[Math.ceil(metric.durations.length * 0.95) - 1],
            },
          ];
        }),
      );
      writeFileSync(
        path.join(root, '.local/reliability/performance-soak.json'),
        JSON.stringify(
          {
            measuredAt: new Date().toISOString(),
            seconds,
            accounts: users.length,
            seededPosts: 1000,
            pacingMs: 6000,
            endpointMix: results,
            memory,
            scope:
              'Local paced regression soak; production capacity and long-duration stability require staging evidence',
          },
          null,
          2,
        ),
      );
      for (const result of Object.values(results)) {
        expect(result.errors).toBe(0);
        expect(result.p95Ms).toBeLessThan(1500);
      }
    },
    900000,
  );

  const rollback = process.env.RUN_RELIABILITY_ROLLBACK === 'true' ? it : it.skip;
  rollback(
    'serves genuine sessions and writes using the previous artifact against the upgraded database',
    async () => {
      const artifact = JSON.parse(
        readFileSync(path.join(root, '.local/reliability/rollback-artifacts.json'), 'utf8'),
      );
      const probe = createServer();
      await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
      const port = (probe.address() as { port: number }).port;
      await new Promise<void>((resolve) => probe.close(() => resolve()));
      const child = spawn(
        process.execPath,
        [path.join(artifact.previousDirectory, 'dist/main.js')],
        {
          cwd: artifact.previousDirectory,
          env: {
            ...process.env,
            PORT: String(port),
            METRICS_PORT: '0',
            PROCESS_ROLE: 'api',
            OTEL_SDK_DISABLED: 'true',
          },
          stdio: ['ignore', 'ignore', 'pipe'],
          windowsHide: true,
        },
      );
      let bootError = '';
      child.stderr?.on('data', chunk => { bootError = (bootError + String(chunk)).slice(-4000); });
      const base = `http://127.0.0.1:${port}`;
      try {
        let ready = false;
        const started = Date.now();
        while (Date.now() - started < 60000 && child.exitCode === null) {
          try {
            ready = (await fetch(base + '/api/v1/health', { signal: AbortSignal.timeout(1000) }))
              .ok;
          } catch {
            /* booting */
          }
          if (ready) break;
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
        if (!ready) throw new Error(`Previous artifact failed readiness (exit ${child.exitCode}): ${bootError}`);
        const me = await request(base)
          .get('/api/v1/auth/me')
          .set('Authorization', 'Bearer ' + actors[0].token)
          .expect(200);
        expect(me.body.user.id).toBe(actors[0].user.id);
        await request(base)
          .get('/api/v1/feed/home')
          .set('Authorization', 'Bearer ' + actors[0].token)
          .expect(200);
        const created = await request(base)
          .post('/api/v1/posts')
          .set('Authorization', 'Bearer ' + actors[0].token)
          .send({ postType: 'text', contentText: 'Previous artifact compatibility write' })
          .expect(201);
        await call('get', '/posts/' + created.body.id, actors[0].token).expect(200);
        writeFileSync(
          path.join(root, '.local/reliability/rollback-result.json'),
          JSON.stringify(
            {
              ...artifact,
              measuredAt: new Date().toISOString(),
              sessionRead: 200,
              feedRead: 200,
              previousWrite: 201,
              candidateRead: 200,
              result: 'passed',
              database: 'Disposable upgraded integration database',
            },
            null,
            2,
          ),
        );
      } finally {
        if (child.exitCode === null) {
          const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
          child.kill();
          await exited;
        }
      }
    },
    90000,
  );
  it('lists real sessions, revokes one, and invalidates all remaining sessions after password reset', async () => {
    const actor = await signup('Gamma');
    const email = 'gamma@journey.test';
    const firstList = await call('get', '/auth/sessions', actor.token).expect(200);
    expect(firstList.body.sessions).toHaveLength(1);
    const firstId = firstList.body.sessions[0].id as string;

    const login = await call('post', '/auth/login').send({ email, password }).expect(200);
    const secondToken = login.body.token as string;
    const secondList = await call('get', '/auth/sessions', secondToken).expect(200);
    expect(secondList.body.sessions).toHaveLength(2);
    expect(secondList.body.sessions.map((session: { id: string }) => session.id)).toContain(
      firstId,
    );

    await call('delete', `/auth/sessions/${firstId}`, secondToken).expect(200);
    await call('get', '/auth/me', actor.token).expect(401);
    await call('get', '/auth/me', secondToken).expect(200);
    await call('delete', `/auth/sessions/${firstId}`, secondToken).expect(404);

    await call('post', '/auth/logout', secondToken).expect(200);
    await call('get', '/auth/me', secondToken).expect(401);
    const replacementBeforeReset = await call('post', '/auth/login')
      .send({ email, password })
      .expect(200);
    const thirdToken = replacementBeforeReset.body.token as string;

    await call('post', '/auth/forgot-password').send({ email }).expect(200);
    await call('post', '/auth/reset-password')
      .send({ email, code: codes.get(email), newPassword: 'NewStability-Test123!' })
      .expect(200);
    await call('get', '/auth/me', thirdToken).expect(401);
    await call('post', '/auth/login').send({ email, password }).expect(401);
    const replacement = await call('post', '/auth/login')
      .send({ email, password: 'NewStability-Test123!' })
      .expect(200);
    await call('get', '/auth/me', replacement.body.token).expect(200);
  });

  it('does not let an old JWT or password restore a purged account', async () => {
    // Earlier journeys log in repeatedly from loopback. Reset only their login
    // budget in this suite's disposable cache, preserving production anti-abuse limits.
    const redis = app.get<Redis>(CACHE_REDIS);
    const keys = await redis.keys('ratelimit:auth:/api/v1/auth/login:*');
    if (keys.length) await redis.del(...keys);
    const actor = await signup('Purged');
    await call('post', '/settings/account/delete', actor.token).expect(201);
    await call('post', '/auth/login').send({ email: 'purged@journey.test', password }).expect(401);
    await prisma.user.update({
      where: { id: actor.user.id },
      data: { deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) },
    });
    expect(await app.get(IdentityService).purgeAccount(actor.user.id)).toEqual({ purged: true });
    const row = await prisma.user.findUnique({ where: { id: actor.user.id } });
    expect(row?.accountStatus).toBe('deleted');
    expect(row?.passwordHash).toBeNull();
    expect(row?.authSubject).toBe(`deleted_${actor.user.id}`);
    expect(await prisma.userSession.count({ where: { userId: actor.user.id } })).toBe(0);
    await call('get', '/auth/me', actor.token).expect(401);
    await call('post', '/settings/account/delete/cancel', actor.token).expect(401);
    await call('post', '/auth/login').send({ email: 'purged@journey.test', password }).expect(401);
  });
});
