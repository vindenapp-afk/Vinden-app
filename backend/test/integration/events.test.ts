import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { setupTestContainers } from '../setup/test-containers';
import { generateId } from '../../src/lib/db/id.helper';
import { SessionTokenService } from '../../src/lib/auth/session-token.service';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { CACHE_REDIS } from '../../src/lib/redis/redis.provider';
import { ZodValidationPipe } from 'nestjs-zod';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

/**
 * Stage 6 flagship: the Events REST lifecycle over real Postgres + Redis, and
 * the headline capacity-race gate (N concurrent RSVPs against capacity C ⇒
 * exactly C winners, no overbooking — real `SELECT … FOR UPDATE`).
 */
describe('Events (Integration)', () => {
  let app: INestApplication;
  let containers: any;
  let prisma: PrismaService;
  let redis: any;

  // tokens == clerkIds; plenty for the race test.
  const TOKENS = ['ea', 'eb', 'ec', 'ed', 'ee', 'ef', 'eg', 'eh', 'ei', 'ej', 'ek', 'el'];
  const ids: Record<string, string> = {};
  const auth = (t: string) => `Bearer ${t}`;

  const H = 60 * 60 * 1000;
  const D = 24 * H;
  const future = (ms: number) => new Date(Date.now() + ms).toISOString();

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
    await app.init();
  }, 90000);

  afterAll(async () => {
    // Let in-flight async fan-out (notification badge emits over the Redis
    // adapter) settle before we tear down Redis, else a late emit races the
    // closing connection and surfaces as an unhandled "Connection is closed".
    await new Promise((res) => setTimeout(res, 2000));
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  beforeEach(async () => {
    await prisma.report.deleteMany({});
    await prisma.eventSave.deleteMany({});
    await prisma.eventAttendee.deleteMany({});
    await prisma.event.deleteMany({});
    await prisma.post.deleteMany({});
    await prisma.communityMember.deleteMany({});
    await prisma.community.deleteMany({});
    await prisma.notification.deleteMany({});
    await prisma.user.deleteMany({});
    await redis.flushall();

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
        },
      });
    }
  });

  const server = () => app.getHttpServer();

  function createBody(overrides: any = {}) {
    return {
      title: 'Integration Event',
      startAt: future(7 * D),
      endAt: future(7 * D + 2 * H),
      timezone: 'Asia/Kolkata',
      venue: 'Hall A',
      category: 'technology',
      eventType: 'workshop',
      ...overrides,
    };
  }

  function createEvent(token: string, overrides: any = {}) {
    return request(server())
      .post('/api/v1/events')
      .set('Authorization', auth(token))
      .send(createBody(overrides));
  }

  // ---- Create / publish / visibility ------------------------------------

  it('creates a published event with a linked card and returns detail', async () => {
    const res = await createEvent('ea', { tags: ['systems'], guidelines: ['Bring a laptop'] });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('upcoming');
    expect(res.body.shareUrl).toContain('hatch://events/');

    const event = await prisma.event.findUnique({ where: { id: res.body.eventId } });
    expect(event?.postId).toBeTruthy();
    const card = await prisma.post.findUnique({ where: { id: event!.postId! } });
    expect(card?.postType).toBe('event');
  });

  it('hides a draft from everyone but the creator', async () => {
    const res = await createEvent('ea', { status: 'draft' });
    expect(res.status).toBe(201);
    const id = res.body.eventId;

    // No card for a draft.
    const event = await prisma.event.findUnique({ where: { id } });
    expect(event?.postId).toBeNull();

    // Creator sees it; a stranger gets 404.
    await request(server())
      .get(`/api/v1/events/${id}`)
      .set('Authorization', auth('ea'))
      .expect(200);
    await request(server())
      .get(`/api/v1/events/${id}`)
      .set('Authorization', auth('eb'))
      .expect(404);
  });

  it('rejects past start / end<=start / bad meeting URL at validation (422)', async () => {
    await createEvent('ea', { startAt: future(-D), endAt: future(-D + H) }).expect(422);
    await createEvent('ea', { startAt: future(7 * D), endAt: future(6 * D) }).expect(422);
    await createEvent('ea', { venue: undefined, meetingUrl: 'http://insecure.example' }).expect(
      422,
    );
  });

  // ---- Capacity race (headline exit gate) --------------------------------

  it('never overbooks: 10 concurrent RSVPs at capacity 4 ⇒ exactly 4 attending + 6×409', async () => {
    const res = await createEvent('ea', { capacity: 4 });
    const id = res.body.eventId;

    const racers = TOKENS.slice(1, 11); // 10 distinct non-creator users
    const results = await Promise.all(
      racers.map((t) =>
        request(server()).post(`/api/v1/events/${id}/rsvp`).set('Authorization', auth(t)),
      ),
    );

    const ok = results.filter((r) => r.status === 200 || r.status === 201).length;
    const full = results.filter((r) => r.status === 409).length;
    expect(ok).toBe(4);
    expect(full).toBe(6);

    const attending = await prisma.eventAttendee.count({
      where: { eventId: id, state: 'attending' },
    });
    expect(attending).toBe(4);
    const event = await prisma.event.findUnique({ where: { id } });
    expect(event?.attendeeCount).toBe(4);
  });

  it('double-RSVP is one row; withdraw frees a slot a new user can claim', async () => {
    const res = await createEvent('ea', { capacity: 1 });
    const id = res.body.eventId;

    await request(server())
      .post(`/api/v1/events/${id}/rsvp`)
      .set('Authorization', auth('eb'))
      .expect(200);
    // Idempotent second RSVP by the same user.
    await request(server())
      .post(`/api/v1/events/${id}/rsvp`)
      .set('Authorization', auth('eb'))
      .expect(200);
    expect(await prisma.eventAttendee.count({ where: { eventId: id, state: 'attending' } })).toBe(
      1,
    );

    // A third user is blocked (full).
    await request(server())
      .post(`/api/v1/events/${id}/rsvp`)
      .set('Authorization', auth('ec'))
      .expect(409);

    // eb withdraws → ec can now claim the freed slot.
    await request(server())
      .delete(`/api/v1/events/${id}/rsvp`)
      .set('Authorization', auth('eb'))
      .expect(200);
    await request(server())
      .post(`/api/v1/events/${id}/rsvp`)
      .set('Authorization', auth('ec'))
      .expect(200);
    const event = await prisma.event.findUnique({ where: { id } });
    expect(event?.attendeeCount).toBe(1);
  });

  it('notifies the creator when someone RSVPs (events category)', async () => {
    const res = await createEvent('ea');
    const id = res.body.eventId;
    await request(server())
      .post(`/api/v1/events/${id}/rsvp`)
      .set('Authorization', auth('eb'))
      .expect(200);

    const notif = await waitFor(
      () =>
        prisma.notification.findFirst({
          where: { recipientId: ids['ea'], notifType: 'event.rsvp' },
        }),
      (n) => !!n,
    );
    expect(notif?.category).toBe('events');
  });

  // ---- Cancel ------------------------------------------------------------

  it('cancel is terminal: RSVP returns 409 afterward and the card stays', async () => {
    const res = await createEvent('ea');
    const id = res.body.eventId;
    await request(server())
      .post(`/api/v1/events/${id}/cancel`)
      .set('Authorization', auth('ea'))
      .expect(200);

    await request(server())
      .post(`/api/v1/events/${id}/rsvp`)
      .set('Authorization', auth('eb'))
      .expect(409);
    const event = await prisma.event.findUnique({ where: { id } });
    expect(event?.status).toBe('cancelled');
    expect(event?.postId).toBeTruthy(); // card remains
  });

  // ---- .ics --------------------------------------------------------------

  it('exports a valid .ics with UTC DTSTART/DTEND', async () => {
    const res = await createEvent('ea');
    const id = res.body.eventId;
    const ics = await request(server())
      .get(`/api/v1/events/${id}/calendar.ics`)
      .set('Authorization', auth('ea'))
      .expect(200);
    expect(ics.text).toContain('BEGIN:VEVENT');
    expect(ics.text).toMatch(/DTSTART:\d{8}T\d{6}Z/);
  });

  // ---- Community events --------------------------------------------------

  it('hides a private-community event from a non-member and shows it to a member', async () => {
    const communityId = generateId();
    await prisma.community.create({
      data: { id: communityId, name: 'Private C', visibility: 'private', createdBy: ids['ea'] },
    });
    await prisma.communityMember.create({
      data: { communityId, userId: ids['ea'], role: 'admin', status: 'active' },
    });
    await prisma.communityMember.create({
      data: { communityId, userId: ids['eb'], role: 'member', status: 'active' },
    });

    const res = await createEvent('ea', { communityId });
    expect(res.status).toBe(201);
    const id = res.body.eventId;

    // Member (eb) sees it; non-member (ec) gets 404.
    await request(server())
      .get(`/api/v1/events/${id}`)
      .set('Authorization', auth('eb'))
      .expect(200);
    await request(server())
      .get(`/api/v1/events/${id}`)
      .set('Authorization', auth('ec'))
      .expect(404);
  });

  it('enforces the community events_enabled / event_access gate', async () => {
    const communityId = generateId();
    await prisma.community.create({
      data: {
        id: communityId,
        name: 'Admins-only Events',
        visibility: 'public',
        eventAccess: 'admins',
        createdBy: ids['ea'],
      },
    });
    await prisma.communityMember.create({
      data: { communityId, userId: ids['ea'], role: 'admin', status: 'active' },
    });
    await prisma.communityMember.create({
      data: { communityId, userId: ids['eb'], role: 'member', status: 'active' },
    });

    // Plain member blocked; admin allowed.
    await createEvent('eb', { communityId }).expect(403);
    await createEvent('ea', { communityId }).expect(201);
  });

  it('lists a community\'s events via ?communityId= and excludes other communities', async () => {
    // The contract the community detail Events tab reads.
    const mk = async (name: string) => {
      const communityId = generateId();
      await prisma.community.create({
        data: { id: communityId, name, visibility: 'public', createdBy: ids['ea'] },
      });
      await prisma.communityMember.create({
        data: { communityId, userId: ids['ea'], role: 'admin', status: 'active' },
      });
      return communityId;
    };
    const a = await mk('Events A');
    const b = await mk('Events B');

    const inA = await createEvent('ea', { communityId: a, title: 'A event' });
    expect(inA.status).toBe(201);
    await createEvent('ea', { communityId: b, title: 'B event' }).expect(201);
    await createEvent('ea', { title: 'Standalone' }).expect(201); // no community

    const listed = await request(server())
      .get(`/api/v1/events?communityId=${a}&chip=all`)
      .set('Authorization', auth('ea'))
      .expect(200);

    const titles = listed.body.items.map((i: any) => i.title);
    expect(titles).toContain('A event');
    expect(titles).not.toContain('B event');
    expect(titles).not.toContain('Standalone');
    // The card carries the fields the Events tab renders.
    const card = listed.body.items.find((i: any) => i.title === 'A event');
    expect(card.communityId).toBe(a);
    expect(card.eventId).toBe(inA.body.eventId);
    expect(card.startAt).toBeTruthy();
    expect(typeof card.attendeeCount).toBe('number');
  });
});
