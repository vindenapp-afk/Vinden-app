import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { setupTestContainers } from '../setup/test-containers';
import { generateId } from '../../src/lib/db/id.helper';
import { ClerkService } from '../../src/lib/clerk/clerk.service';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { CACHE_REDIS } from '../../src/lib/redis/redis.provider';
import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

/**
 * Stage 8 flagship — the recruiter hiring loop over real Postgres + Redis +
 * BullMQ: company CRUD + duplicate-name guard, the §15.2 403 matrix, follow +
 * counter, publish → follower notification + ATS scores via the real bus, the
 * status pipeline, company-scoped interview conflicts, paused semantics, share,
 * and cascading delete.
 */
describe('Company & Recruiter Panel (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let redis: any;
  const auth = (t: string) => `Bearer ${t}`;
  const server = () => app.getHttpServer();

  // A = admin/recruiter, B = seeker/applicant, C = follower, M = member, N = other-company admin.
  const TOKENS = ['ca', 'cb', 'cc', 'cm', 'cn'];
  const ids: Record<string, string> = {};

  async function waitFor<T>(fn: () => Promise<T>, pred: (v: T) => boolean, ms = 9000): Promise<T> {
    const start = Date.now();
    for (;;) {
      const v = await fn();
      if (pred(v)) return v;
      if (Date.now() - start > ms) return v;
      await new Promise((res) => setTimeout(res, 200));
    }
  }

  async function resumeFor(token: string): Promise<string> {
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
    await prisma.candidateResume.create({
      data: {
        userId: ids[token],
        resumeMediaId: mediaId,
        status: 'ready',
        keywords: ['python', 'redis'],
      },
    });
    return mediaId;
  }

  beforeAll(async () => {
    process.env.LINK_PREVIEW_ENABLED = 'false';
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
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ClerkService)
      .useValue(clerkMock)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ZodValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    prisma = app.get(PrismaService);
    redis = app.get(CACHE_REDIS);
    await app.init();

    for (const t of TOKENS) {
      ids[t] = generateId();
      await prisma.user.create({
        data: {
          id: ids[t],
          clerkId: t,
          primaryEmail: `${t}@hatch.app`,
          username: t,
          firstName: t.toUpperCase(),
          accountStatus: 'active',
          isOnboardingComplete: true,
          lastActiveAt: new Date(),
        },
      });
    }
  }, 90000);

  afterAll(async () => {
    await new Promise((res) => setTimeout(res, 1500));
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  let companyId: string;
  let jobId: string;
  let applicationId: string;

  it('creates a company (creator becomes admin) and blocks duplicate live names', async () => {
    const res = await request(server())
      .post('/api/v1/companies')
      .set('Authorization', auth('ca'))
      .send({
        name: 'Acme Labs',
        industryTags: ['AI'],
        size: 's10_20',
        investmentStage: 'series_a',
      })
      .expect(201);
    companyId = res.body.id;
    expect(res.body.viewer.role).toBe('admin');

    await request(server())
      .post('/api/v1/companies')
      .set('Authorization', auth('cb'))
      .send({ name: 'acme labs' }) // case-insensitive duplicate
      .expect(409);
  });

  it('enforces the §15.2 recruiter matrix on the job panel', async () => {
    // Non-member → 403.
    await request(server())
      .get(`/api/v1/companies/${companyId}/jobs/panel`)
      .set('Authorization', auth('cb'))
      .expect(403);

    // Plain member → still 403.
    await request(server())
      .post(`/api/v1/companies/${companyId}/members`)
      .set('Authorization', auth('ca'))
      .send({ userId: ids.cm, role: 'member', title: 'Engineer' })
      .expect(201);
    await request(server())
      .get(`/api/v1/companies/${companyId}/jobs/panel`)
      .set('Authorization', auth('cm'))
      .expect(403);

    // Moderator → 200.
    await request(server())
      .patch(`/api/v1/companies/${companyId}/members/${ids.cm}`)
      .set('Authorization', auth('ca'))
      .send({ role: 'moderator' })
      .expect(200);
    await request(server())
      .get(`/api/v1/companies/${companyId}/jobs/panel`)
      .set('Authorization', auth('cm'))
      .expect(200);
  });

  it('rejects a hiring contact who is not a member, accepts a member', async () => {
    await request(server())
      .post(`/api/v1/companies/${companyId}/jobs`)
      .set('Authorization', auth('ca'))
      .send({
        roleTitle: 'Backend Engineer',
        employmentType: 'full_time',
        workMode: 'remote',
        hiringContactId: ids.cb, // not a member
        skills: ['python', 'redis'],
        status: 'active',
      })
      .expect(422);

    const res = await request(server())
      .post(`/api/v1/companies/${companyId}/jobs`)
      .set('Authorization', auth('ca'))
      .send({
        roleTitle: 'Backend Engineer',
        employmentType: 'full_time',
        workMode: 'remote',
        hiringContactId: ids.ca, // admin is a member
        skills: ['python', 'redis'],
        status: 'active',
      })
      .expect(201);
    jobId = res.body.id;
    expect(res.body.status).toBe('active');
  });

  it('follows the company (counter increments) and notifies followers on publish', async () => {
    await request(server())
      .post(`/api/v1/companies/${companyId}/follow`)
      .set('Authorization', auth('cc'))
      .send({ following: true })
      .expect(200);
    const co = await prisma.company.findUnique({ where: { id: companyId } });
    expect(co?.followerCount).toBe(1);

    // Publish a fresh draft → follower C gets an activities notification.
    const draft = await request(server())
      .post(`/api/v1/companies/${companyId}/jobs`)
      .set('Authorization', auth('ca'))
      .send({
        roleTitle: 'Data Engineer',
        employmentType: 'full_time',
        workMode: 'remote',
        hiringContactId: ids.ca,
        skills: ['python'],
        status: 'draft',
      })
      .expect(201);
    await request(server())
      .post(`/api/v1/companies/${companyId}/jobs/${draft.body.id}/status`)
      .set('Authorization', auth('ca'))
      .send({ to: 'active' })
      .expect(200);

    const notif = await waitFor(
      () =>
        prisma.notification.findFirst({
          where: { recipientId: ids.cc, notifType: 'job.published' },
        }),
      (n) => !!n,
    );
    expect(notif).toBeTruthy();
    const published = await prisma.job.findUnique({ where: { id: draft.body.id } });
    expect(published?.postedAt).toBeTruthy();
  });

  it('scores an applicant via the real bus and ranks them for the recruiter', async () => {
    await resumeFor('cb');
    // Give the applicant a matching skill so scores are non-trivial.
    await prisma.userSkill.create({ data: { userId: ids.cb, skill: 'python' } });

    const applied = await request(server())
      .post(`/api/v1/jobs/${jobId}/apply`)
      .set('Authorization', auth('cb'))
      .send({ coverLetter: 'Keen to help.' })
      .expect(201);
    applicationId = applied.body.id;

    // ATS worker writes five columns.
    const scored = await waitFor(
      () => prisma.jobApplication.findUnique({ where: { id: applicationId } }),
      (a) => a?.matchScore != null,
    );
    expect(scored?.matchScore).not.toBeNull();
    expect(scored?.profileCompletenessScore).not.toBeNull();

    const list = await request(server())
      .get(`/api/v1/companies/${companyId}/jobs/${jobId}/applicants`)
      .set('Authorization', auth('ca'))
      .expect(200);
    expect(list.body.items.length).toBe(1);
    expect(list.body.items[0].applicationId).toBe(applicationId);

    // The seeker's own applied list never carries scores.
    const mine = await request(server())
      .get('/api/v1/jobs/applied')
      .set('Authorization', auth('cb'))
      .expect(200);
    const card = mine.body.items.find((i: any) => i.jobId === jobId);
    expect(card.application).toBeDefined();
    expect(card.application.matchScore).toBeUndefined();
    expect(JSON.stringify(card)).not.toContain('matchScore');
  });

  it('advances the pipeline (notifies applicant) and rejects illegal backward moves', async () => {
    await request(server())
      .patch(`/api/v1/applications/${applicationId}/status`)
      .set('Authorization', auth('ca'))
      .send({ to: 'shortlisted' })
      .expect(200);
    const n = await waitFor(
      () =>
        prisma.notification.findFirst({
          where: { recipientId: ids.cb, notifType: 'application.status_changed' },
        }),
      (x) => !!x,
    );
    expect(n).toBeTruthy();

    // Backward move → 409.
    await request(server())
      .patch(`/api/v1/applications/${applicationId}/status`)
      .set('Authorization', auth('ca'))
      .send({ to: 'under_review' })
      .expect(409);
  });

  it('schedules an interview (auto-advance) with a company-scoped conflict rule', async () => {
    const soon = new Date(Date.now() + 3 * 86400_000).toISOString();
    await request(server())
      .post(`/api/v1/applications/${applicationId}/interviews`)
      .set('Authorization', auth('ca'))
      .send({ scheduledAt: soon, durationMinutes: 60, mode: 'online' })
      .expect(201);
    const advanced = await prisma.jobApplication.findUnique({ where: { id: applicationId } });
    expect(advanced?.status).toBe('interview');

    // Overlapping slot for the same candidate → 409.
    const overlap = new Date(Date.now() + 3 * 86400_000 + 30 * 60_000).toISOString();
    await request(server())
      .post(`/api/v1/applications/${applicationId}/interviews`)
      .set('Authorization', auth('ca'))
      .send({ scheduledAt: overlap, durationMinutes: 30, mode: 'online' })
      .expect(409);

    // Same candidate, same slot, at ANOTHER company → passes (isolation §15.2).
    const otherCompany = await request(server())
      .post('/api/v1/companies')
      .set('Authorization', auth('cn'))
      .send({ name: 'Globex' })
      .expect(201);
    const otherJob = await request(server())
      .post(`/api/v1/companies/${otherCompany.body.id}/jobs`)
      .set('Authorization', auth('cn'))
      .send({
        roleTitle: 'SRE',
        employmentType: 'full_time',
        workMode: 'remote',
        hiringContactId: ids.cn,
        skills: ['python'],
        status: 'active',
      })
      .expect(201);
    const otherApp = await request(server())
      .post(`/api/v1/jobs/${otherJob.body.id}/apply`)
      .set('Authorization', auth('cb'))
      .send({})
      .expect(201);
    await request(server())
      .post(`/api/v1/applications/${otherApp.body.id}/interviews`)
      .set('Authorization', auth('cn'))
      .send({ scheduledAt: soon, durationMinutes: 60, mode: 'online' })
      .expect(201);
  });

  it('pauses a job (hidden from apply, readable detail) and resumes it', async () => {
    await request(server())
      .post(`/api/v1/companies/${companyId}/jobs/${jobId}/status`)
      .set('Authorization', auth('ca'))
      .send({ to: 'paused' })
      .expect(200);

    // Apply is blocked.
    await request(server())
      .post(`/api/v1/jobs/${jobId}/apply`)
      .set('Authorization', auth('cc'))
      .send({})
      .expect(409);

    // Detail still renders (status paused).
    const detail = await request(server())
      .get(`/api/v1/jobs/${jobId}`)
      .set('Authorization', auth('cc'))
      .expect(200);
    expect(detail.body.status).toBe('paused');

    // Resume restores the original posted_at.
    const before = await prisma.job.findUnique({ where: { id: jobId } });
    await request(server())
      .post(`/api/v1/companies/${companyId}/jobs/${jobId}/status`)
      .set('Authorization', auth('ca'))
      .send({ to: 'active' })
      .expect(200);
    const after = await prisma.job.findUnique({ where: { id: jobId } });
    expect(after?.postedAt?.toISOString()).toBe(before?.postedAt?.toISOString());
  });

  it('shares a job as a feed post', async () => {
    const res = await request(server())
      .post(`/api/v1/companies/${companyId}/jobs/${jobId}/share`)
      .set('Authorization', auth('ca'))
      .send({ audience: 'everyone' })
      .expect(200);
    expect(res.body.feedPostId).toBeTruthy();
    const post = await prisma.post.findUnique({ where: { id: res.body.feedPostId } });
    expect(post?.postType).toBe('job');
    expect(post?.jobId).toBe(jobId);
  });

  it('deletes the job (notifies applicant) then the company (404 everywhere)', async () => {
    await request(server())
      .delete(`/api/v1/companies/${companyId}/jobs/${jobId}`)
      .set('Authorization', auth('ca'))
      .expect(200);
    const del = await waitFor(
      () =>
        prisma.notification.findFirst({
          where: { recipientId: ids.cb, notifType: 'job.deleted' },
        }),
      (x) => !!x,
    );
    expect(del).toBeTruthy();

    await request(server())
      .delete(`/api/v1/companies/${companyId}`)
      .set('Authorization', auth('ca'))
      .expect(200);
    await request(server())
      .get(`/api/v1/companies/${companyId}`)
      .set('Authorization', auth('ca'))
      .expect(404);
  });
});
