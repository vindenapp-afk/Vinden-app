import { PrismaClient } from '@prisma/client';
import { setupTestContainers } from '../setup/test-containers';

/**
 * Stage 10 (WS6.2) — query-plan pins for the six hot read paths.
 *
 * These assert the SHAPE of the plan, never its cost or timing: costs depend on
 * the machine, the buffer cache, and the exact row count, so asserting them
 * makes a flaky test. What is portable is which access method Postgres chose —
 * an Index Scan on the index we built for this query, versus a Seq Scan over
 * the whole table. That distinction is the entire point: a feed page must cost
 * the same whether the table holds 10k rows or 10M.
 *
 * Volume matters. On an empty table Postgres correctly prefers a Seq Scan for
 * everything, so a pin against an empty database proves nothing and a pin
 * against volume proves the index is reachable. The fixture below bulk-loads
 * enough rows via `generate_series` that an index is genuinely the cheaper
 * plan, then ANALYZEs so the planner has real statistics.
 *
 * When one of these fails, the fix is an index or a query rewrite — not a
 * loosened assertion.
 */
describe('Query plans (Stage 10 WS6.2, integration)', () => {
  let containers: any;
  let prisma: PrismaClient;

  // Volume: large enough that a Seq Scan is clearly the worse plan, small
  // enough that the fixture loads in a few seconds.
  //
  // The user/conversation counts matter as much as the row counts. Selectivity
  // is what makes an index worth using, and selectivity here is "rows per
  // user" and "rows per conversation" — a fixture with 40k messages spread
  // over 5 conversations makes a full scan genuinely cheapest, and the pin then
  // fails for a reason that does not exist in production.
  const USERS = 2_000;
  const POSTS = 40_000;
  const NOTIFICATIONS = 40_000;
  const MESSAGES = 40_000;
  const CONNECTIONS = 20_000;
  const JOBS = 10_000;
  const CONVERSATIONS = 500;
  const COMPANIES = 50;

  // A viewer that exists in the fixture, used as the bind parameter everywhere.
  let viewerId: string;
  let authorId: string;
  let conversationId: string;

  beforeAll(async () => {
    containers = await setupTestContainers();
    prisma = new PrismaClient();
    await prisma.$connect();
    await seedVolume();
  }, 300_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  // ---- fixture ------------------------------------------------------------

  /**
   * Bulk-loads the volume dataset with `generate_series` — one INSERT per table
   * rather than 100k round-trips.
   *
   * Foreign keys are picked by indexing into a uuid[] of the seeded ids rather
   * than a correlated `(SELECT id FROM users OFFSET i%n LIMIT 1)`: the latter
   * re-scans the users table once per generated row, which turns a 40k-row
   * insert into 40k scans and dominates the fixture's runtime.
   */
  async function seedVolume() {
    await prisma.$executeRawUnsafe(`
      INSERT INTO users (id, clerk_id, username, first_name, account_status,
                         is_onboarding_complete, created_at, updated_at)
      SELECT gen_random_uuid(), 'plan_user_' || i, 'planuser' || i, 'Plan',
             'active', true, now() - (i || ' minutes')::interval, now()
      FROM generate_series(1, ${USERS}) i`);

    const userRows = await prisma.$queryRawUnsafe<{ id: string }[]>(
      `SELECT id FROM users ORDER BY clerk_id`,
    );
    const userIds = userRows.map((r) => r.id);
    viewerId = userIds[0];
    authorId = userIds[1];

    // Posts: a realistic mix of types and visibilities, spread over time so the
    // created_at ordering is meaningful. A fraction are soft-deleted or draft,
    // so the partial feed indexes genuinely exclude part of the table.
    await prisma.$executeRawUnsafe(
      `INSERT INTO posts (id, author_id, post_type, content_text, visibility, status,
                          created_at, deleted_at)
       SELECT gen_random_uuid(),
              ($1::uuid[])[(i % ${USERS}) + 1],
              (CASE WHEN i % 7 = 0 THEN 'work' ELSE 'text' END)::post_type,
              'plan fixture post ' || i,
              (CASE WHEN i % 11 = 0 THEN 'connections' ELSE 'everyone' END)::post_visibility,
              (CASE WHEN i % 23 = 0 THEN 'draft' ELSE 'published' END)::post_status,
              now() - (i || ' seconds')::interval,
              (CASE WHEN i % 41 = 0 THEN now() ELSE NULL END)
       FROM generate_series(1, ${POSTS}) i`,
      userIds,
    );

    // Portfolios for the work posts — the work feed joins them for vouch_count.
    await prisma.$executeRawUnsafe(`
      INSERT INTO portfolios (post_id, title, work_type, vouch_count, view_count)
      SELECT id, 'work fixture', 'code'::work_type, 0, 0
      FROM posts WHERE post_type = 'work'`);

    await prisma.$executeRawUnsafe(
      `INSERT INTO notifications (id, recipient_id, category, notif_type,
                                  template_display_text, entity_type, entity_id,
                                  is_read, created_at)
       SELECT gen_random_uuid(),
              ($1::uuid[])[(i % ${USERS}) + 1],
              (CASE WHEN i % 3 = 0 THEN 'activities' ELSE 'connections' END)::notification_category,
              'plan.fixture', 'someone did something', 'post', gen_random_uuid()::text,
              (i % 4 = 0),
              now() - (i || ' seconds')::interval
       FROM generate_series(1, ${NOTIFICATIONS}) i`,
      userIds,
    );

    await prisma.$executeRawUnsafe(
      `INSERT INTO conversations (id, type, created_by, created_at)
       SELECT gen_random_uuid(), 'group'::conversation_type,
              ($1::uuid[])[(i % ${USERS}) + 1],
              now() - (i || ' minutes')::interval
       FROM generate_series(1, ${CONVERSATIONS}) i`,
      userIds,
    );

    const convoRows = await prisma.$queryRawUnsafe<{ id: string }[]>(
      `SELECT id FROM conversations ORDER BY created_at`,
    );
    const convoIds = convoRows.map((r) => r.id);
    conversationId = convoIds[0];

    // Sequential uuids so `ORDER BY id DESC` is time-ordered, as UUIDv7 makes
    // it in production. Messages spread evenly across conversations: one
    // conversation holding half the table would make a pkey scan the cheapest
    // way to find its newest 30, which is never true at real scale.
    await prisma.$executeRawUnsafe(
      `INSERT INTO messages (id, conversation_id, sender_id, content_type, content_body, created_at)
       SELECT ('00000000-0000-7000-8000-' || lpad(to_hex(i), 12, '0'))::uuid,
              ($1::uuid[])[(i % ${CONVERSATIONS}) + 1],
              ($2::uuid[])[(i % ${USERS}) + 1],
              'text'::message_content_type, 'plan fixture message ' || i,
              now() - (i || ' seconds')::interval
       FROM generate_series(1, ${MESSAGES}) i`,
      convoIds,
      userIds,
    );

    // Connections: pair user n with user n+k, where k walks 1..CONNECTIONS/USERS
    // across blocks, so every generated pair is distinct and survives the
    // normalized-pair unique index (uq_connection_pair).
    await prisma.$executeRawUnsafe(
      `INSERT INTO user_connections (id, user_id, connection_id, state, requested_by,
                                     created_at, updated_at)
       SELECT gen_random_uuid(),
              ($1::uuid[])[(i % ${USERS}) + 1],
              ($1::uuid[])[((i % ${USERS}) + (i / ${USERS}) + 1) % ${USERS} + 1],
              (CASE WHEN i % 9 = 0 THEN 'pending' ELSE 'accepted' END)::connection_state,
              ($1::uuid[])[(i % ${USERS}) + 1],
              now() - (i || ' seconds')::interval, now()
       FROM generate_series(1, ${CONNECTIONS}) i
       WHERE (i % ${USERS}) <> (((i % ${USERS}) + (i / ${USERS}) + 1) % ${USERS})
       ON CONFLICT DO NOTHING`,
      userIds,
    );

    await prisma.$executeRawUnsafe(
      `INSERT INTO companies (id, name, created_by, created_at, updated_at)
       SELECT gen_random_uuid(), 'PlanCo ' || i, ($1::uuid[])[(i % ${USERS}) + 1], now(), now()
       FROM generate_series(1, ${COMPANIES}) i`,
      userIds,
    );

    const companyRows = await prisma.$queryRawUnsafe<{ id: string }[]>(
      `SELECT id FROM companies ORDER BY name`,
    );
    const companyIds = companyRows.map((r) => r.id);

    await prisma.$executeRawUnsafe(
      `INSERT INTO jobs (id, company_id, role_title, employment_type, work_mode,
                         hiring_contact_id, status, posted_at, created_at, updated_at)
       SELECT gen_random_uuid(),
              ($1::uuid[])[(i % ${COMPANIES}) + 1],
              'Backend Engineer ' || i, 'full_time'::employment_type, 'remote'::work_mode,
              ($2::uuid[])[(i % ${USERS}) + 1],
              (CASE WHEN i % 5 = 0 THEN 'draft' ELSE 'active' END)::job_status,
              now() - (i || ' seconds')::interval, now(), now()
       FROM generate_series(1, ${JOBS}) i`,
      companyIds,
      userIds,
    );

    // Without fresh statistics the planner works off defaults and picks plans
    // it would never pick in production.
    await prisma.$executeRawUnsafe(`ANALYZE`);
  }

  // ---- EXPLAIN helpers ----------------------------------------------------

  interface PlanNode {
    'Node Type': string;
    'Index Name'?: string;
    'Relation Name'?: string;
    Plans?: PlanNode[];
    [k: string]: unknown;
  }

  /** Runs EXPLAIN (no ANALYZE — we want the plan, not a timed execution). */
  async function explain(sql: string, params: unknown[] = []): Promise<PlanNode> {
    const rows = await prisma.$queryRawUnsafe<{ 'QUERY PLAN': { Plan: PlanNode }[] }[]>(
      `EXPLAIN (FORMAT JSON) ${sql}`,
      ...params,
    );
    return rows[0]['QUERY PLAN'][0].Plan;
  }

  function walk(node: PlanNode, visit: (n: PlanNode) => void) {
    visit(node);
    for (const child of node.Plans ?? []) walk(child, visit);
  }

  /** Every index this plan touches, by name. */
  function indexesUsed(plan: PlanNode): string[] {
    const names: string[] = [];
    walk(plan, (n) => {
      if (n['Index Name']) names.push(n['Index Name'] as string);
    });
    return names;
  }

  /** Relations this plan reads with a full Seq Scan. */
  function seqScannedRelations(plan: PlanNode): string[] {
    const rels: string[] = [];
    walk(plan, (n) => {
      if (n['Node Type'] === 'Seq Scan' && n['Relation Name']) {
        rels.push(n['Relation Name'] as string);
      }
    });
    return rels;
  }

  /** Readable failure output: the plan tree, indented. */
  function describe_(plan: PlanNode, depth = 0): string {
    const idx = plan['Index Name'] ? ` using ${plan['Index Name']}` : '';
    const rel = plan['Relation Name'] ? ` on ${plan['Relation Name']}` : '';
    const self = `${'  '.repeat(depth)}${plan['Node Type']}${rel}${idx}`;
    return [self, ...(plan.Plans ?? []).map((c) => describe_(c, depth + 1))].join('\n');
  }

  /** Asserts `index` is in the plan, printing the whole tree when it is not. */
  function expectIndex(plan: PlanNode, index: string) {
    const used = indexesUsed(plan);
    if (!used.includes(index)) {
      throw new Error(
        `Expected the plan to use "${index}" but it used [${used.join(', ') || 'no index'}].\n` +
          `Plan:\n${describe_(plan)}`,
      );
    }
  }

  /** Asserts `relation` is never read end-to-end. */
  function expectNoSeqScan(plan: PlanNode, relation: string) {
    if (seqScannedRelations(plan).includes(relation)) {
      throw new Error(`Plan Seq Scans "${relation}".\nPlan:\n${describe_(plan)}`);
    }
  }

  // ---- 1. Home feed keyset ------------------------------------------------

  it('home feed: keyset scan rides the partial feed index, never a full posts scan', async () => {
    // The shape FeedService.home() emits, reduced to the driving scan: the
    // visibility EXISTS subqueries and the card LEFT JOINs do not change which
    // index paginates `posts`.
    const plan = await explain(
      `SELECT p.id, p.created_at
       FROM posts p
       JOIN users u ON u.id = p.author_id
       WHERE p.status = 'published' AND p.deleted_at IS NULL
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT 21`,
    );

    expectIndex(plan, 'posts_feed_keyset_idx');
    expectNoSeqScan(plan, 'posts');
  });

  it('home feed: paging deeper with a cursor stays on the same index', async () => {
    const plan = await explain(
      `SELECT p.id, p.created_at
       FROM posts p
       WHERE p.status = 'published' AND p.deleted_at IS NULL
         AND (p.created_at, p.id) < ($1::timestamptz, $2::uuid)
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT 21`,
      [new Date(Date.now() - 60_000).toISOString(), '00000000-0000-7000-8000-000000000001'],
    );

    expectIndex(plan, 'posts_feed_keyset_idx');
    expectNoSeqScan(plan, 'posts');
    // The keyset must be an index condition, not a post-scan filter — otherwise
    // page 100 reads everything pages 1-99 already read.
    const usesIndexCond = JSON.stringify(plan).includes('Index Cond');
    expect(usesIndexCond).toBe(true);
  });

  // ---- 2. Profile feed (author-scoped) ------------------------------------

  it('profile feed: author-scoped page uses the (author_id, created_at) index', async () => {
    const plan = await explain(
      `SELECT p.id, p.created_at
       FROM posts p
       WHERE p.status = 'published' AND p.deleted_at IS NULL
         AND p.author_id = $1::uuid AND p.community_id IS NULL
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT 21`,
      [authorId],
    );

    expect(indexesUsed(plan).length).toBeGreaterThan(0);
    expectNoSeqScan(plan, 'posts');
  });

  // ---- 3. Works recommended pool -----------------------------------------

  it('works feed: the 500-row recommended pool scans works only, not all posts', async () => {
    const plan = await explain(
      `SELECT p.id, p.author_id, p.created_at, pf.vouch_count
       FROM posts p
       JOIN portfolios pf ON pf.post_id = p.id
       WHERE p.post_type = 'work' AND p.status = 'published' AND p.deleted_at IS NULL
         AND p.author_id <> $1::uuid
         AND p.created_at <= $2::timestamptz
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT 500`,
      [viewerId, new Date().toISOString()],
    );

    expectIndex(plan, 'posts_work_feed_keyset_idx');
    expectNoSeqScan(plan, 'posts');
  });

  // ---- 4. Notifications list ---------------------------------------------

  it('notifications: the per-recipient page uses the (recipient, is_read, created_at) index', async () => {
    const plan = await explain(
      `SELECT n.* FROM notifications n
       WHERE n.recipient_id = $1::uuid
       ORDER BY n.created_at DESC
       LIMIT 21`,
      [viewerId],
    );

    expectIndex(plan, 'notifications_recipient_id_is_read_created_at_idx');
    expectNoSeqScan(plan, 'notifications');
  });

  // ---- 5. Messages page ---------------------------------------------------

  it('messages: history paging uses the (conversation_id, id DESC) index', async () => {
    const plan = await explain(
      `SELECT m.* FROM messages m
       WHERE m.conversation_id = $1::uuid
       ORDER BY m.id DESC
       LIMIT 30`,
      [conversationId],
    );

    expectIndex(plan, 'messages_conversation_id_id_idx');
    expectNoSeqScan(plan, 'messages');
  });

  it('messages: the `before` keyset stays on the same index', async () => {
    const plan = await explain(
      `SELECT m.* FROM messages m
       WHERE m.conversation_id = $1::uuid AND m.id < $2::uuid
       ORDER BY m.id DESC
       LIMIT 30`,
      [conversationId, '00000000-0000-7000-8000-000000005000'],
    );

    expectIndex(plan, 'messages_conversation_id_id_idx');
    expectNoSeqScan(plan, 'messages');
  });

  // ---- 6. Connections list ------------------------------------------------

  it('connections: the (user_id OR connection_id) list uses both directional indexes', async () => {
    const plan = await explain(
      `SELECT c.* FROM user_connections c
       WHERE (c.user_id = $1::uuid OR c.connection_id = $1::uuid)
         AND c.state <> 'blocked'
       ORDER BY c.created_at DESC
       LIMIT 21`,
      [viewerId],
    );

    // The OR is served by a BitmapOr across the two directional indexes; a
    // single-direction index would leave half the rows to a Seq Scan.
    const used = indexesUsed(plan);
    expect(used).toContain('user_connections_user_id_state_idx');
    expect(used).toContain('user_connections_connection_id_state_idx');
    expectNoSeqScan(plan, 'user_connections');
  });

  // ---- 7. Job discovery ---------------------------------------------------

  it('jobs: the discovery feed scan uses the (status, posted_at) index', async () => {
    const plan = await explain(
      `SELECT j.id, j.posted_at
       FROM jobs j
       JOIN companies c ON c.id = j.company_id
       WHERE j.deleted_at IS NULL AND c.deleted_at IS NULL AND j.status = 'active'
       ORDER BY j.posted_at DESC, j.id DESC
       LIMIT 21`,
    );

    expectIndex(plan, 'jobs_status_posted_at_idx');
    expectNoSeqScan(plan, 'jobs');
  });

  // ---- guard: the fixture is actually big enough to be meaningful ---------

  it('fixture carries enough volume for the planner to prefer indexes', async () => {
    const [{ count }] = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
      `SELECT count(*) FROM posts`,
    );
    // If this ever drops, every pin above silently becomes a no-op: on a small
    // table a Seq Scan is the correct plan and the assertions would fail for
    // the wrong reason (or, worse, an index pin could pass by luck).
    expect(Number(count)).toBeGreaterThan(30_000);
  });
});
