import { setupTestContainers } from '../setup/test-containers';
import { PrismaClient } from '@prisma/client';
import { generateId } from '../../src/lib/db/id.helper';

describe('Database Migration', () => {
  let containers: any;

  beforeAll(async () => {
    containers = await setupTestContainers();
  }, 60000);

  afterAll(async () => {
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  it('applies the migration history cleanly (tables reachable)', async () => {
    // setupTestContainers already ran `prisma migrate deploy`.
    const prisma = new PrismaClient();
    await prisma.$connect();
    const userCount = await prisma.user.count();
    expect(userCount).toBe(0);
    await prisma.$disconnect();
  });

  it('creates the Stage 3 raw-SQL objects (extensions, tsv, trgm indexes, checks)', async () => {
    const prisma = new PrismaClient();
    await prisma.$connect();

    const exts = await prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname IN ('pg_trgm', 'citext')`;
    expect(exts.map((e) => e.extname).sort()).toEqual(['citext', 'pg_trgm']);

    const [tsv] = await prisma.$queryRaw<{ ok: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'search_documents' AND column_name = 'tsv'
      ) AS ok`;
    expect(tsv.ok).toBe(true);

    const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE indexname IN (
        'search_documents_tsv_idx', 'users_username_trgm_idx',
        'users_name_trgm_idx', 'post_tags_tag_trgm_idx'
      )`;
    expect(indexes).toHaveLength(4);

    // Stage 3's posts_feed_published_idx ("created_at" DESC) was superseded in
    // Stage 10 by posts_feed_keyset_idx ("created_at" DESC, "id" DESC) — the
    // feed keysets paginate on (created_at, id), so the tiebreaker belongs in
    // the index. The old one was a strict prefix and is dropped.
    const feedIndexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE indexname IN (
        'posts_feed_published_idx', 'posts_feed_keyset_idx', 'posts_work_feed_keyset_idx'
      )`;
    expect(feedIndexes.map((i) => i.indexname).sort()).toEqual([
      'posts_feed_keyset_idx',
      'posts_work_feed_keyset_idx',
    ]);

    const checks = await prisma.$queryRaw<{ conname: string }[]>`
      SELECT conname FROM pg_constraint WHERE conname IN ('chk_repost_self', 'chk_comment_depth')`;
    expect(checks.map((c) => c.conname).sort()).toEqual(['chk_comment_depth', 'chk_repost_self']);

    await prisma.$disconnect();
  });

  it('creates the Stage 4 messaging tables, indexes, and check constraints', async () => {
    const prisma = new PrismaClient();
    await prisma.$connect();

    // Tables reachable
    expect(await prisma.conversation.count()).toBe(0);
    expect(await prisma.message.count()).toBe(0);
    expect(await prisma.messageHide.count()).toBe(0);
    expect(await prisma.userDevice.count()).toBe(0);

    // users.last_active_at column (Stage-1 heartbeat debt finally migrated)
    const [lastActive] = await prisma.$queryRaw<{ ok: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'users' AND column_name = 'last_active_at'
      ) AS ok`;
    expect(lastActive.ok).toBe(true);

    // Partial unique index for nonce dedupe + the DM/community unique keys
    const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE indexname IN (
        'uq_messages_client_nonce',
        'conversations_direct_key_key',
        'conversations_community_id_key',
        'user_devices_push_token_key'
      )`;
    expect(indexes.map((i) => i.indexname).sort()).toEqual([
      'conversations_community_id_key',
      'conversations_direct_key_key',
      'uq_messages_client_nonce',
      'user_devices_push_token_key',
    ]);

    // Stage 4 CHECK constraints
    const checks = await prisma.$queryRaw<{ conname: string }[]>`
      SELECT conname FROM pg_constraint WHERE conname IN (
        'chk_direct_key_scope', 'chk_community_scope',
        'chk_no_self_reply', 'chk_no_self_forward', 'chk_location_pair'
      )`;
    expect(checks.map((c) => c.conname).sort()).toEqual([
      'chk_community_scope',
      'chk_direct_key_scope',
      'chk_location_pair',
      'chk_no_self_forward',
      'chk_no_self_reply',
    ]);

    await prisma.$disconnect();
  });

  it('creates the Stage 5 community tables, indexes, enum, and constraints', async () => {
    const prisma = new PrismaClient();
    await prisma.$connect();

    // New tables reachable
    expect(await prisma.communityTag.count()).toBe(0);
    expect(await prisma.communityGuideline.count()).toBe(0);
    expect(await prisma.communityInvite.count()).toBe(0);
    expect(await prisma.communityJoinRequest.count()).toBe(0);
    expect(await prisma.communityAnalyticsDaily.count()).toBe(0);

    // visibility is now an enum-typed column
    const [vis] = await prisma.$queryRaw<{ udt_name: string }[]>`
      SELECT udt_name FROM information_schema.columns
      WHERE table_name = 'communities' AND column_name = 'visibility'`;
    expect(vis.udt_name).toBe('community_visibility');

    // reports.community_id + its moderator-panel index
    const [reportCol] = await prisma.$queryRaw<{ ok: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'reports' AND column_name = 'community_id'
      ) AS ok`;
    expect(reportCol.ok).toBe(true);

    // Partial unique indexes for one-live invite / join-request per (community, user)
    const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE indexname IN (
        'uq_community_invites_pending', 'uq_community_join_requests_pending',
        'community_members_user_id_idx'
      )`;
    expect(indexes.map((i) => i.indexname).sort()).toEqual([
      'community_members_user_id_idx',
      'uq_community_invites_pending',
      'uq_community_join_requests_pending',
    ]);

    // no-self-invite CHECK
    const checks = await prisma.$queryRaw<{ conname: string }[]>`
      SELECT conname FROM pg_constraint WHERE conname = 'chk_no_self_invite'`;
    expect(checks).toHaveLength(1);

    await prisma.$disconnect();
  });

  it('creates the Stage 6 event tables, enums, indexes, unique link, and CHECKs', async () => {
    const prisma = new PrismaClient();
    await prisma.$connect();

    // New tables reachable
    expect(await prisma.event.count()).toBe(0);
    expect(await prisma.eventSpeaker.count()).toBe(0);
    expect(await prisma.eventGuideline.count()).toBe(0);
    expect(await prisma.eventTag.count()).toBe(0);
    expect(await prisma.eventAttendee.count()).toBe(0);
    expect(await prisma.eventSave.count()).toBe(0);

    // status is an enum-typed column
    const [status] = await prisma.$queryRaw<{ udt_name: string }[]>`
      SELECT udt_name FROM information_schema.columns
      WHERE table_name = 'events' AND column_name = 'status'`;
    expect(status.udt_name).toBe('event_status');

    // events.post_id unique link + the discover default-scan index
    const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE indexname IN (
        'events_post_id_key', 'events_status_start_at_idx',
        'event_attendees_user_id_state_idx'
      )`;
    expect(indexes.map((i) => i.indexname).sort()).toEqual([
      'event_attendees_user_id_state_idx',
      'events_post_id_key',
      'events_status_start_at_idx',
    ]);

    // The three raw-SQL CHECK constraints (arch §13.6)
    const checks = await prisma.$queryRaw<{ conname: string }[]>`
      SELECT conname FROM pg_constraint WHERE conname IN (
        'chk_event_time_order', 'chk_event_capacity', 'chk_event_attendee_ct'
      )`;
    expect(checks.map((c) => c.conname).sort()).toEqual([
      'chk_event_attendee_ct',
      'chk_event_capacity',
      'chk_event_time_order',
    ]);

    await prisma.$disconnect();
  });

  it('creates the Stage 7 job tables, enums, indexes, unique, NOT NULL, and CHECKs', async () => {
    const prisma = new PrismaClient();
    await prisma.$connect();

    // New tables reachable
    expect(await prisma.company.count()).toBe(0);
    expect(await prisma.job.count()).toBe(0);
    expect(await prisma.jobSkillRequired.count()).toBe(0);
    expect(await prisma.jobLocation.count()).toBe(0);
    expect(await prisma.jobSave.count()).toBe(0);
    expect(await prisma.jobHide.count()).toBe(0);
    expect(await prisma.jobApplication.count()).toBe(0);
    expect(await prisma.jobPreference.count()).toBe(0);
    expect(await prisma.candidateResume.count()).toBe(0);

    // co_founder value added to the shared employment_type enum
    const enumVals = await prisma.$queryRaw<{ enumlabel: string }[]>`
      SELECT enumlabel FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'employment_type'`;
    expect(enumVals.map((e) => e.enumlabel)).toContain('co_founder');

    // resume_media_id is NOT NULL (the immutable apply snapshot)
    const [resumeCol] = await prisma.$queryRaw<{ is_nullable: string }[]>`
      SELECT is_nullable FROM information_schema.columns
      WHERE table_name = 'job_applications' AND column_name = 'resume_media_id'`;
    expect(resumeCol.is_nullable).toBe('NO');

    // The feed-scan index + the (job_id, applicant_id) duplicate-apply unique
    const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE indexname IN (
        'jobs_status_posted_at_idx', 'job_applications_job_id_applicant_id_key',
        'job_hides_pkey'
      )`;
    expect(indexes.map((i) => i.indexname).sort()).toEqual([
      'job_applications_job_id_applicant_id_key',
      'job_hides_pkey',
      'jobs_status_posted_at_idx',
    ]);

    // The five raw-SQL salary/score CHECK constraints (arch §14.5)
    const checks = await prisma.$queryRaw<{ conname: string }[]>`
      SELECT conname FROM pg_constraint WHERE conname IN (
        'chk_job_salary_nonneg', 'chk_job_salary_order',
        'chk_jobpref_salary_nonneg', 'chk_jobpref_salary_order',
        'chk_application_scores'
      )`;
    expect(checks.map((c) => c.conname).sort()).toEqual([
      'chk_application_scores',
      'chk_job_salary_nonneg',
      'chk_job_salary_order',
      'chk_jobpref_salary_nonneg',
      'chk_jobpref_salary_order',
    ]);

    await prisma.$disconnect();
  });

  it('creates the Stage 8 company tables, enums, partial unique, FK, and CHECKs', async () => {
    const prisma = new PrismaClient();
    await prisma.$connect();

    // New tables reachable
    expect(await prisma.companyLocation.count()).toBe(0);
    expect(await prisma.companySocialLink.count()).toBe(0);
    expect(await prisma.companyBenefit.count()).toBe(0);
    expect(await prisma.companyCultureMedia.count()).toBe(0);
    expect(await prisma.companyMember.count()).toBe(0);
    expect(await prisma.companyFollow.count()).toBe(0);
    expect(await prisma.interview.count()).toBe(0);

    // Additive enum values
    const jobStatus = await prisma.$queryRaw<{ enumlabel: string }[]>`
      SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'job_status'`;
    expect(jobStatus.map((e) => e.enumlabel)).toContain('paused');
    const postType = await prisma.$queryRaw<{ enumlabel: string }[]>`
      SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'post_type'`;
    expect(postType.map((e) => e.enumlabel)).toContain('job');
    const reportType = await prisma.$queryRaw<{ enumlabel: string }[]>`
      SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'report_entity_type'`;
    expect(reportType.map((e) => e.enumlabel)).toContain('company');

    // posts.job_id / posts.company_id + the company-posts index; events.company_id FK
    const cols = await prisma.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'posts' AND column_name IN ('job_id', 'company_id')`;
    expect(cols.map((c) => c.column_name).sort()).toEqual(['company_id', 'job_id']);
    const [eventsFk] = await prisma.$queryRaw<{ ok: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_name = 'events' AND constraint_name = 'events_company_id_fkey'
      ) AS ok`;
    expect(eventsFk.ok).toBe(true);

    // The partial unique name index + the three new CHECKs
    const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE indexname = 'companies_name_live_uniq'`;
    expect(indexes).toHaveLength(1);
    const checks = await prisma.$queryRaw<{ conname: string }[]>`
      SELECT conname FROM pg_constraint WHERE conname IN (
        'chk_application_scores_v1', 'chk_interview_duration', 'chk_company_follower_count'
      )`;
    expect(checks.map((c) => c.conname).sort()).toEqual([
      'chk_application_scores_v1',
      'chk_company_follower_count',
      'chk_interview_duration',
    ]);

    // Partial unique proves: two live same-name companies collide; soft-delete
    // one → the name is reusable.
    const owner = generateId();
    await prisma.user.create({
      data: { id: owner, authSubject: `mig-${owner}`, accountStatus: 'active' },
    });
    const c1 = generateId();
    await prisma.company.create({ data: { id: c1, name: 'DupCo', createdBy: owner } });
    await expect(
      prisma.company.create({ data: { id: generateId(), name: 'DupCo', createdBy: owner } }),
    ).rejects.toThrow();
    await prisma.company.update({ where: { id: c1 }, data: { deletedAt: new Date() } });
    const c2 = generateId();
    await prisma.company.create({ data: { id: c2, name: 'DupCo', createdBy: owner } });
    // cleanup
    await prisma.company.deleteMany({ where: { id: { in: [c1, c2] } } });
    await prisma.user.delete({ where: { id: owner } });

    await prisma.$disconnect();
  });

  it('creates the Stage 9 work-section tables, enums, unique, columns, and CHECKs', async () => {
    const prisma = new PrismaClient();
    await prisma.$connect();

    // New tables reachable
    expect(await prisma.workSkill.count()).toBe(0);
    expect(await prisma.workVouch.count()).toBe(0);
    expect(await prisma.workIntent.count()).toBe(0);
    expect(await prisma.workCommunityShare.count()).toBe(0);
    expect(await prisma.workView.count()).toBe(0);
    expect(await prisma.workLinkClick.count()).toBe(0);
    expect(await prisma.workDailyStat.count()).toBe(0);

    // New enums
    const intentType = await prisma.$queryRaw<{ enumlabel: string }[]>`
      SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'work_intent_type'`;
    expect(intentType.map((e) => e.enumlabel).sort()).toEqual([
      'beta_testers',
      'collaborators',
      'feedback',
      'hiring',
      'investors',
      'opportunities',
      'showcasing',
    ]);
    const viewSource = await prisma.$queryRaw<{ enumlabel: string }[]>`
      SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'work_view_source'`;
    expect(viewSource.map((e) => e.enumlabel)).toContain('community');

    // portfolios gained the two denorm counters
    const cols = await prisma.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'portfolios' AND column_name IN ('vouch_count', 'view_count')`;
    expect(cols.map((c) => c.column_name).sort()).toEqual(['view_count', 'vouch_count']);

    // The (post, voucher, skill) uniqueness that makes double-vouching impossible
    const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE indexname IN (
        'work_vouches_post_id_voucher_id_skill_key',
        'work_community_shares_community_id_created_at_idx',
        'work_skills_skill_idx'
      )`;
    expect(indexes.map((i) => i.indexname).sort()).toEqual([
      'work_community_shares_community_id_created_at_idx',
      'work_skills_skill_idx',
      'work_vouches_post_id_voucher_id_skill_key',
    ]);

    // The two hand-appended CHECK constraints
    const checks = await prisma.$queryRaw<{ conname: string }[]>`
      SELECT conname FROM pg_constraint WHERE conname IN (
        'chk_work_views_dwell_nonneg', 'chk_work_vouches_weight_nonneg'
      )`;
    expect(checks.map((c) => c.conname).sort()).toEqual([
      'chk_work_views_dwell_nonneg',
      'chk_work_vouches_weight_nonneg',
    ]);

    await prisma.$disconnect();
  });

  it('REGRESSION: the Stage 4 migration does not drop the Stage 3 FTS objects', async () => {
    // `prisma migrate dev` wanted to DROP search_documents.tsv, its GIN index,
    // and post_tags_tag_trgm_idx (raw-SQL objects invisible to schema.prisma).
    // Those drops were removed by hand; guard that they survive a full replay.
    const prisma = new PrismaClient();
    await prisma.$connect();

    const [tsv] = await prisma.$queryRaw<{ ok: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'search_documents' AND column_name = 'tsv'
      ) AS ok`;
    expect(tsv.ok).toBe(true);

    const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE indexname IN (
        'search_documents_tsv_idx', 'post_tags_tag_trgm_idx'
      )`;
    expect(indexes).toHaveLength(2);

    await prisma.$disconnect();
  });
});
