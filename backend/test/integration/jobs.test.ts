import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import http from 'http';
import request from 'supertest';
import { setupTestContainers } from '../setup/test-containers';
import { generateId } from '../../src/lib/db/id.helper';
import { SessionTokenService } from '../../src/lib/auth/session-token.service';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { CACHE_REDIS } from '../../src/lib/redis/redis.provider';
import { JobsService } from '../../src/modules/jobs';
import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { ResumeParseWorker } from '../../src/workers/resume-parse.worker';
import { EventDispatcher } from '../../src/lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../src/lib/domain/events/event-factory';
import { Job } from 'bullmq';

/**
 * Stage 7 flagship: the seeker hiring loop over real Postgres + Redis + BullMQ —
 * preferences gate, résumé-required apply, duplicate-apply kill, ATS scores via
 * the real bus, hide/save toggles, and the résumé-parse pipeline against an
 * in-process HTTP stub standing in for the Python sidecar (WS9.3).
 */
describe('Jobs (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let redis: any;
  let jobs: JobsService;
  let stub: http.Server;
  let stubKeywords: string[] = ['python', 'redis', 'postgresql'];

  const TOKENS = ['ja', 'jb', 'jc'];
  const ids: Record<string, string> = {};
  const auth = (t: string) => `Bearer ${t}`;

  async function waitFor<T>(fn: () => Promise<T>, pred: (v: T) => boolean, ms = 8000): Promise<T> {
    const start = Date.now();
    for (;;) {
      const v = await fn();
      if (pred(v)) return v;
      if (Date.now() - start > ms) return v;
      await new Promise((res) => setTimeout(res, 200));
    }
  }

  beforeAll(async () => {
    process.env.LINK_PREVIEW_ENABLED = 'false';
    // In-process résumé-parse sidecar stub.
    stub = http.createServer((req, res) => {
      if (req.url === '/v1/resume/parse') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ keywords: stubKeywords, model: 'stub' }));
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise<void>((resolve) => stub.listen(0, resolve));
    const port = (stub.address() as any).port;
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${port}`;
    process.env.AI_SERVICE_TOKEN = 'test-token';

    containers = await setupTestContainers();

    const clerkMock = {
      verifySessionToken: jest.fn(async (token: string) => ({
        sub: token,
        email: `${token}@hatch.app`,
        sessionId: `sess_${token}`,
      })),
      getUser: jest.fn(),
      listUserSessions: jest.fn().mockResolvedValue({ data: [] }),
      revokeSession: jest.fn().mockResolvedValue({}),
    };

    const { AppModule } = await import('../../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SessionTokenService)
      .useValue(clerkMock)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ZodValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    prisma = app.get(PrismaService);
    redis = app.get(CACHE_REDIS);
    jobs = app.get(JobsService);
    await app.init();
  }, 90000);

  afterAll(async () => {
    await new Promise((res) => setTimeout(res, 2000));
    if (app) await app.close();
    await new Promise<void>((resolve) => stub.close(() => resolve()));
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  let companyId: string;
  let backendJobId: string;

  beforeEach(async () => {
    await prisma.jobApplication.deleteMany({});
    await prisma.jobSave.deleteMany({});
    await prisma.jobHide.deleteMany({});
    await prisma.job.deleteMany({});
    await prisma.company.deleteMany({});
    await prisma.candidateResume.deleteMany({});
    await prisma.jobPreference.deleteMany({});
    await prisma.report.deleteMany({});
    await prisma.notification.deleteMany({});
    await prisma.mediaAsset.deleteMany({});
    await prisma.user.deleteMany({});
    await redis.flushall();
    stubKeywords = ['python', 'redis', 'postgresql'];

    for (const t of TOKENS) {
      ids[t] = generateId();
      await prisma.user.create({
        data: {
          id: ids[t],
          authSubject: t,
          primaryEmail: `${t}@hatch.app`,
          username: t,
          firstName: t.toUpperCase(),
          accountStatus: 'active',
          isOnboardingComplete: true,
          lastActiveAt: new Date(),
        },
      });
    }

    companyId = generateId();
    await prisma.company.create({
      data: { id: companyId, name: 'Demo Labs', createdBy: ids.ja, industryTags: ['AI'] },
    });
    // ja = hiring contact; backend job requires python/redis.
    const created = await jobs.createJob({
      companyId,
      roleTitle: 'Backend Engineer',
      employmentType: 'full_time',
      workMode: 'remote',
      hiringContactId: ids.ja,
      skills: ['python', 'redis'],
      salaryMin: 1000000,
      salaryMax: 3000000,
      status: 'active',
    } as any);
    backendJobId = created.id;
  });

  const server = () => app.getHttpServer();

  it('rolls back resume completion when outbox recording fails, then safely retries', async () => {
    const mediaId = generateId();
    await prisma.mediaAsset.create({ data: {
      id: mediaId, ownerUserId: ids.jb, kind: 'resume', storageKey: `resumes/${mediaId}.pdf`,
      contentType: 'application/pdf', byteSize: 1024, status: 'ready',
    } });
    await prisma.candidateResume.create({ data: {
      userId: ids.jb, resumeMediaId: mediaId, status: 'processing',
    } });
    const worker = app.get(ResumeParseWorker);
    const event = createDomainEvent('resume.uploaded', 'user', ids.jb, ids.jb, {
      userId: ids.jb, resumeMediaId: mediaId,
    });
    const job = { data: event } as Job<typeof event>;
    await redis.set(`event:processed:${worker.consumerName}:${event.event_id}`, '1', 'EX', 604800);
    const record = jest.spyOn(app.get(EventDispatcher), 'record')
      .mockRejectedValueOnce(new Error('outbox unavailable'));
    try {
      await expect(worker.process(job)).rejects.toThrow('outbox unavailable');
      expect((await prisma.candidateResume.findUniqueOrThrow({ where: { userId: ids.jb } })).status)
        .toBe('processing');
      await worker.process(job);
      expect((await prisma.candidateResume.findUniqueOrThrow({ where: { userId: ids.jb } })).status)
        .toBe('ready');
      record.mockClear();
      await worker.process(job);
      expect(record).not.toHaveBeenCalled();
    } finally {
      record.mockRestore();
    }
  });

  async function uploadResume(token: string): Promise<string> {
    const mediaId = generateId();
    await prisma.mediaAsset.create({
      data: {
        id: mediaId,
        ownerUserId: ids[token],
        kind: 'resume',
        storageKey: `resumes/${mediaId}.pdf`,
        contentType: 'application/pdf',
        byteSize: 1024,
        status: 'ready',
      },
    });
    await request(server())
      .put('/api/v1/jobs/resume')
      .set('Authorization', auth(token))
      .send({ resumeMediaId: mediaId })
      .expect(200);
    return mediaId;
  }

  const fullPrefs = {
    role: 'Backend',
    workModes: ['remote'],
    jobTypes: ['full_time'],
  };

  it('gates preferences on the required trio (422 preferences_incomplete)', async () => {
    await request(server())
      .put('/api/v1/jobs/preferences')
      .set('Authorization', auth('jb'))
      .send({ role: 'Backend' })
      .expect(422);

    const ok = await request(server())
      .put('/api/v1/jobs/preferences')
      .set('Authorization', auth('jb'))
      .send(fullPrefs);
    expect(ok.status).toBe(200);
    expect(ok.body.preferencesSet).toBe(true);
  });

  it('requires a résumé to apply, then succeeds once uploaded', async () => {
    await request(server())
      .post(`/api/v1/jobs/${backendJobId}/apply`)
      .set('Authorization', auth('jb'))
      .send({})
      .expect(422);

    await uploadResume('jb');

    const res = await request(server())
      .post(`/api/v1/jobs/${backendJobId}/apply`)
      .set('Authorization', auth('jb'))
      .send({ coverLetter: 'hire me' });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('applied');
  });

  it('kills a duplicate apply at the constraint (409 already_applied)', async () => {
    await uploadResume('jb');
    await request(server())
      .post(`/api/v1/jobs/${backendJobId}/apply`)
      .set('Authorization', auth('jb'))
      .send({})
      .expect(201);
    await request(server())
      .post(`/api/v1/jobs/${backendJobId}/apply`)
      .set('Authorization', auth('jb'))
      .send({})
      .expect(409);
  });

  it('scores an application via the real bus and notifies the hiring contact', async () => {
    await uploadResume('jb');
    const res = await request(server())
      .post(`/api/v1/jobs/${backendJobId}/apply`)
      .set('Authorization', auth('jb'))
      .send({})
      .expect(201);

    const scored = await waitFor(
      () => prisma.jobApplication.findUnique({ where: { id: res.body.id } }),
      (a) => a?.matchScore != null,
    );
    expect(scored?.matchScore).not.toBeNull();
    expect(scored?.skillMatchScore).toBe(100); // résumé keywords python/redis cover both

    const notif = await waitFor(
      () =>
        prisma.notification.findFirst({
          where: { recipientId: ids.ja, notifType: 'application.submitted' },
        }),
      (n) => !!n,
    );
    expect(notif?.category).toBe('activities');
  });

  it('parses the résumé through the sidecar stub and stores keywords', async () => {
    await uploadResume('jb');
    const ready = await waitFor(
      () => prisma.candidateResume.findUnique({ where: { userId: ids.jb } }),
      (r) => r?.status === 'ready',
    );
    expect(ready?.status).toBe('ready');
    expect(ready?.keywords).toEqual(['python', 'redis', 'postgresql']);
  });

  it('feed matches on preferences; hidden jobs vanish but stay reachable in detail', async () => {
    await request(server())
      .put('/api/v1/jobs/preferences')
      .set('Authorization', auth('jb'))
      .send(fullPrefs)
      .expect(200);

    const feed = await request(server())
      .get('/api/v1/jobs')
      .set('Authorization', auth('jb'))
      .expect(200);
    expect(feed.body.items.map((i: any) => i.jobId)).toContain(backendJobId);
    expect(feed.body.viewer.preferencesSet).toBe(true);

    // Hide it → gone from feed, still readable in detail.
    await request(server())
      .post(`/api/v1/jobs/${backendJobId}/hide`)
      .set('Authorization', auth('jb'))
      .expect(200);
    const feed2 = await request(server()).get('/api/v1/jobs').set('Authorization', auth('jb'));
    expect(feed2.status).toBe(200);
    expect(feed2.body.items.map((i: any) => i.jobId)).not.toContain(backendJobId);
    const detail = await request(server())
      .get(`/api/v1/jobs/${backendJobId}`)
      .set('Authorization', auth('jb'))
      .expect(200);
    expect(detail.body.viewer.isHidden).toBe(true);
    expect(detail.body.hiringContact.userId).toBe(ids.ja);
  });

  it('save toggle is race-safe under a double-tap (one row)', async () => {
    await Promise.all([
      request(server()).post(`/api/v1/jobs/${backendJobId}/save`).set('Authorization', auth('jb')),
      request(server()).post(`/api/v1/jobs/${backendJobId}/save`).set('Authorization', auth('jb')),
    ]);
    const count = await prisma.jobSave.count({ where: { jobId: backendJobId, userId: ids.jb } });
    expect(count).toBeLessThanOrEqual(1);
  });

  it('apply-to-closed is 409; applied history keeps a removed job as a tombstone', async () => {
    await uploadResume('jb');
    await request(server())
      .post(`/api/v1/jobs/${backendJobId}/apply`)
      .set('Authorization', auth('jb'))
      .send({})
      .expect(201);

    // Soft-delete the applied-to job → still in the applied list as removed.
    await prisma.job.update({ where: { id: backendJobId }, data: { deletedAt: new Date() } });
    const applied = await request(server())
      .get('/api/v1/jobs/applied')
      .set('Authorization', auth('jb'))
      .expect(200);
    expect(applied.body.items).toHaveLength(1);
    expect(applied.body.items[0].removed).toBe(true);

    // A closed job blocks apply.
    const closedId = generateId();
    await prisma.job.create({
      data: {
        id: closedId,
        companyId,
        roleTitle: 'Closed',
        employmentType: 'full_time',
        workMode: 'remote',
        status: 'closed',
        hiringContactId: ids.ja,
        postedAt: new Date(),
      },
    });
    await request(server())
      .post(`/api/v1/jobs/${closedId}/apply`)
      .set('Authorization', auth('jb'))
      .send({})
      .expect(409);
  });

  it('no-match preferences return keyword-ranked recommendations', async () => {
    await uploadResume('jb'); // keywords python/redis/postgresql
    await waitFor(
      () => prisma.candidateResume.findUnique({ where: { userId: ids.jb } }),
      (r) => r?.status === 'ready',
    );
    await request(server())
      .put('/api/v1/jobs/preferences')
      .set('Authorization', auth('jb'))
      .send({ role: 'Nonexistent Wizard', workModes: ['onsite'], jobTypes: ['internship'] })
      .expect(200);

    const feed = await request(server())
      .get('/api/v1/jobs')
      .set('Authorization', auth('jb'))
      .expect(200);
    expect(feed.body.items).toHaveLength(0);
    expect(feed.body.recommendations.map((r: any) => r.jobId)).toContain(backendJobId);
  });

  it('reports a job idempotently (community_id null)', async () => {
    await request(server())
      .post(`/api/v1/jobs/${backendJobId}/report`)
      .set('Authorization', auth('jb'))
      .send({ reason: 'spam' })
      .expect(200);
    const dup = await request(server())
      .post(`/api/v1/jobs/${backendJobId}/report`)
      .set('Authorization', auth('jb'))
      .send({ reason: 'spam' })
      .expect(200);
    expect(dup.body.warning).toBeTruthy();
    const report = await prisma.report.findFirst({
      where: { entityType: 'job', entityId: backendJobId },
    });
    expect(report?.communityId).toBeNull();
  });
});
