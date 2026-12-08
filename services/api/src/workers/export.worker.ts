import { Processor } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { QUEUES } from '../infra/queue/queues';
import { DomainEvent } from '../infra/events/event-envelope';
import { createDomainEvent } from '../infra/events/event-factory';
import { PrismaService } from '../infra/db/prisma.service';
import { StorageService } from '../infra/storage/storage.service';
import { EventDispatcher } from '../infra/queue/event-dispatcher.service';
import { IdempotentEventHandler } from '../infra/queue/idempotent-handler';
import { generateId } from '../infra/db/id.helper';
import { AssessmentReport, candidateView } from '../domain/assessment';
import {
  EXPORT_AVAILABLE_SECONDS,
  exportInflightKey,
  exportLatestKey,
} from '../domain/privacy/export-keys';

/**
 * Stage 10 (WS5.2) — the real account-data export pipeline. Replaces the
 * Stage-2 stub that enqueued 'export-data' onto the ACTIVITY_LOG queue where
 * no consumer picked it up (requests were silently dropped).
 *
 * Flow: SettingsService emits `account.export_requested` → dispatcher routes it
 * here → gather the user's data via reads → upload ONE private JSON to S3
 * (`exports/<userId>/<uuid>.json` — never a CDN URL) → remember the key in
 * Redis for 24h → emit `account.export_ready` (no URL; the settings screen
 * asks GET /settings/account/export for a short-lived link), actor-less so
 * the notification fan-out's skip-own-action rule doesn't drop it.
 *
 * Failures throw so BullMQ retries (global 3-attempt default); the in-flight
 * Redis lock set by SettingsService is released on success AND on final
 * failure paths via TTL (1h) — no explicit unlock needed for correctness,
 * but we clear it on success so the user can immediately request again.
 */
@Processor(QUEUES.EXPORTS)
export class ExportWorker extends IdempotentEventHandler {
  private readonly logger = new Logger(ExportWorker.name);

  get consumerName() {
    return 'export-worker';
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly dispatcher: EventDispatcher,
  ) {
    super();
  }

  async handle(event: DomainEvent): Promise<void> {
    if (event.type !== 'account.export_requested') return;
    const userId = event.entity_id;

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) {
      // Purged/missing user: nothing to export, don't retry.
      this.logger.warn(`Export skipped — user ${userId} not found or deleted`);
      return;
    }

    const data = await this.gather(userId);
    const key = `exports/${userId}/${generateId()}.json`;
    await this.storage.putObject(key, JSON.stringify(data, null, 2), 'application/json');
    const expiresAt = new Date(Date.now() + EXPORT_AVAILABLE_SECONDS * 1000).toISOString();
    await this.redis.set(
      exportLatestKey(userId),
      JSON.stringify({ key, expiresAt }),
      'EX',
      EXPORT_AVAILABLE_SECONDS,
    );

    // Release the in-flight lock so a follow-up export can start immediately.
    await this.redis.del(exportInflightKey(userId));

    // actor_id = null (system convention, the work.recruiter_viewed precedent):
    // the requester IS the recipient, and the fan-out worker drops
    // notifications where recipient === actor.
    await this.dispatcher.emit(
      createDomainEvent('account.export_ready', 'user', userId, null, {
        targetUserId: userId,
        expiresAt,
      }),
    );

    this.logger.log(`Export ready for user ${userId} (${key})`);
  }

  /**
   * One JSON document with everything the user authored or configured.
   * Reads only — soft-deleted content excluded. Media is referenced by URL,
   * not embedded (the export stays one bounded JSON).
   */
  private async gather(userId: string) {
    const [
      user,
      roleProfiles,
      experiences,
      educations,
      skills,
      socialLinks,
      topics,
      posts,
      comments,
      communityMemberships,
      jobApplications,
      vouchesGiven,
      notificationSettings,
      githubConnection,
    ] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          primaryEmail: true,
          username: true,
          firstName: true,
          lastName: true,
          headline: true,
          pronouns: true,
          location: true,
          aboutMe: true,
          avatarUrl: true,
          coverImageUrl: true,
          createdAt: true,
        },
      }),
      this.prisma.roleProfile.findMany({ where: { userId } }),
      this.prisma.userExperience.findMany({ where: { userId } }),
      this.prisma.userEducation.findMany({ where: { userId } }),
      this.prisma.userSkill.findMany({ where: { userId } }),
      this.prisma.userSocialLink.findMany({ where: { userId } }),
      this.prisma.userTopic.findMany({ where: { userId } }),
      this.prisma.post.findMany({
        where: { authorId: userId, deletedAt: null },
        select: {
          id: true,
          postType: true,
          contentText: true,
          visibility: true,
          communityId: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.comment.findMany({
        where: { authorId: userId, deletedAt: null },
        select: { id: true, postId: true, contentText: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.communityMember.findMany({
        where: { userId },
        select: { communityId: true, role: true, status: true, joinedAt: true },
      }),
      this.prisma.jobApplication.findMany({
        where: { applicantId: userId },
        select: { id: true, jobId: true, status: true, appliedAt: true },
      }),
      this.prisma.workVouch.findMany({
        where: { voucherId: userId },
        select: { postId: true, skill: true, note: true, createdAt: true },
      }),
      this.prisma.userNotificationSettings.findUnique({ where: { userId } }),
      // Identity and state only: stored tokens are never exported.
      this.prisma.githubConnection.findUnique({
        where: { userId },
        select: {
          login: true,
          githubUserId: true,
          status: true,
          connectedAt: true,
          revokedAt: true,
        },
      }),
    ]);

    // Blueprint 10: the candidate flow's data. Assessment reports go out in the
    // candidate view (5.2: company-only detail never reaches candidate surfaces).
    const [interviews, reports, sharedEvidence, submissions, sandboxRuns] = await Promise.all([
      this.prisma.aiInterviewSession.findMany({
        where: { userId },
        select: {
          postId: true,
          roleFamily: true,
          status: true,
          consentPolicyVersion: true,
          consentedAt: true,
          startedAt: true,
          completedAt: true,
          turns: {
            orderBy: { idx: 'asc' },
            select: { idx: true, question: true, answer: true, askedAt: true, answeredAt: true },
          },
        },
      }),
      this.prisma.assessmentReport.findMany({
        where: { userId },
        select: { postId: true, createdAt: true, report: true },
      }),
      this.prisma.applicationEvidence.findMany({
        where: { application: { applicantId: userId } },
        select: { applicationId: true, createdAt: true, payload: true },
      }),
      this.prisma.workSubmission.findMany({
        where: { userId },
        select: { postId: true, repoFullName: true, branch: true, commitSha: true, lockedAt: true },
      }),
      this.prisma.sandboxRun.findMany({
        where: { post: { authorId: userId } },
        select: {
          postId: true,
          commitSha: true,
          status: true,
          buildOk: true,
          testsPassed: true,
          testsFailed: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      profile: user,
      roleProfiles,
      experiences,
      educations,
      skills,
      socialLinks,
      topics,
      posts,
      comments,
      communityMemberships,
      jobApplications,
      vouchesGiven,
      notificationSettings,
      githubConnection,
      workSubmissions: submissions,
      interviews,
      assessmentReports: reports.map((r) => ({
        postId: r.postId,
        createdAt: r.createdAt,
        ...candidateView(r.report as unknown as AssessmentReport),
      })),
      sharedEvidence,
      sandboxRuns,
    };
  }
}
