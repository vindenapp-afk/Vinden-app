import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { RealtimeEmitter } from '../../infra/realtime';
import { StorageService } from '../../infra/storage/storage.service';

// Safety caps for lists the v1 API returns whole (no cursor). Far above
// realistic sizes, so responses are unchanged in practice; they stop one
// request from loading an unbounded table. Paginating these is a breaking
// change, proposed in docs/api/API-AUDIT.md (B4).
const MAX_LISTED_SESSIONS = 100;

export interface RoutingDecision {
  route: 'onboarding' | 'home';
  user: {
    id: string;
    /**
     * Null until onboarding assigns one. Clients that address the profile
     * routes (`GET /profiles/:username/...`) key off this, so it ships with the
     * routing decision rather than forcing a second lookup.
     */
    username: string | null;
    email: string;
    firstName: string;
    lastName: string;
    avatarUrl: string;
  };
  onboardingStep?: number;
}

/**
 * Identity service — routing-decision lookup, the 30-day account purge, and the
 * durable session endpoints.
 */
@Injectable()
export class IdentityService {
  private readonly logger = new Logger(IdentityService.name);

  constructor(
    private prisma: PrismaService,
    private eventDispatcher: EventDispatcher,
    private emitter: RealtimeEmitter,
    private storage: StorageService,
  ) {}

  /**
   * Returns the routing decision for a user.
   * Called by GET /auth/me after sign-in to determine navigation.
   *
   * Routing decision table (arch §6):
   * - isOnboardingComplete = false → route to onboarding (with step)
   * - isOnboardingComplete = true  → route to home
   */
  async getRoutingDecision(userId: string): Promise<RoutingDecision> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const userPayload = {
      id: user.id,
      username: user.username ?? null,
      email: user.primaryEmail || '',
      firstName: user.firstName || '',
      lastName: user.lastName || '',
      avatarUrl: user.avatarUrl || '',
    };

    if (!user.isOnboardingComplete) {
      return {
        route: 'onboarding',
        user: userPayload,
        onboardingStep: user.onboardingStep,
      };
    }

    return {
      route: 'home',
      user: userPayload,
    };
  }

  /** Powers Settings → Security → Active Sessions. */
  async listSessions(authSubject: string, currentSessionId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { authSubject: authSubject },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('Account not found');
    const sessions = await this.prisma.userSession.findMany({
      where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      take: MAX_LISTED_SESSIONS,
    });
    return {
      sessions: sessions.map((session) => ({
        id: session.id,
        status: 'active',
        createdAt: session.createdAt.getTime(),
        lastActiveAt: null,
        expireAt: session.expiresAt.getTime(),
        isCurrent: session.id === currentSessionId,
      })),
    };
  }

  /**
   * Stage 10 (WS5.1) — the REAL 30-day account purge. Fired by the delayed
   * `account.purge` SCHEDULER job that SettingsService.requestAccountDeletion
   * schedules; skip-guarded on accountStatus so a cancellation that raced the
   * job fire is a safe no-op (belt and braces — cancel also removes the job).
   *
   * Policy (flagged for product sign-off, Stage-10 plan Appendix C #3):
   * authored content (posts/comments/messages) is KEPT but attributed to the
   * anonymized user row; private/relationship rows are hard-deleted. Vouches
   * given are deleted (they carry free-text notes); the portfolios.vouch_count
   * denorm self-heals via the nightly counter reconcile.
   */
  async purgeAccount(userId: string): Promise<{ purged: boolean }> {
    // The conditional status transition obtains a row lock inside the same
    // transaction as the purge. Cancellation can win first, or see a terminal
    // deleted row afterward, but it cannot reactivate an anonymized account.
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const deletionEvent = createDomainEvent('user.deleted', 'user', userId, null, { userId });
    const storageKeys: string[] = [];
    const purged = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.user.updateMany({
        where: {
          id: userId,
          accountStatus: 'pending_deletion',
          deletedAt: { lte: cutoff },
        },
        data: { accountStatus: 'deleted' },
      });
      if (claimed.count !== 1) return false;

      await tx.identity.deleteMany({ where: { userId } });
      await tx.userSession.deleteMany({ where: { userId } });
      await tx.userRecentSearch.deleteMany({ where: { userId } });
      await tx.userTopic.deleteMany({ where: { userId } });
      await tx.userNotificationSettings.deleteMany({ where: { userId } });
      await tx.userPrivacySettings.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { recipientId: userId } });
      await tx.postSave.deleteMany({ where: { userId } });
      await tx.jobSave.deleteMany({ where: { userId } });
      await tx.jobHide.deleteMany({ where: { userId } });
      await tx.userBlock.deleteMany({
        where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      });
      await tx.workVouch.deleteMany({ where: { voucherId: userId } });
      await tx.githubConnection.deleteMany({ where: { userId } });
      // Evidence the candidate shared with companies goes with the account.
      // A trigger refuses this delete anywhere else; the flag is local to this
      // transaction. The company's access log (ids and times only) stays.
      await tx.$executeRaw`SELECT set_config('app.evidence_purge', 'on', true)`;
      await tx.applicationEvidence.deleteMany({ where: { application: { applicantId: userId } } });
      // Interview answers and transcripts, assessment reports and sandbox output.
      await tx.aiInterviewSession.deleteMany({ where: { userId } });
      await tx.assessmentReport.deleteMany({ where: { userId } });
      await tx.sandboxRun.deleteMany({ where: { post: { authorId: userId } } });
      // Profile detail and job-seeking data are personal, not authored content.
      await tx.userExperience.deleteMany({ where: { userId } });
      await tx.userEducation.deleteMany({ where: { userId } });
      await tx.roleProfile.deleteMany({ where: { userId } });
      await tx.userSocialLink.deleteMany({ where: { userId } });
      await tx.linkedProfile.deleteMany({ where: { userId } });
      await tx.seekerMatchProfile.deleteMany({ where: { userId } });
      // Résumés: the profile copy and every per-application snapshot. The
      // application rows stay (companies keep their pipeline history) but the
      // media rows go, so recruiters see "Resume not uploaded".
      const profileResume = await tx.candidateResume.findUnique({
        where: { userId },
        select: { resumeMediaId: true },
      });
      const appliedResumes = await tx.jobApplication.findMany({
        where: { applicantId: userId },
        select: { resumeMediaId: true },
      });
      const resumeIds = [
        ...new Set([
          ...(profileResume ? [profileResume.resumeMediaId] : []),
          ...appliedResumes.map((a) => a.resumeMediaId),
        ]),
      ];
      await tx.candidateResume.deleteMany({ where: { userId } });
      await tx.jobApplication.updateMany({
        where: { applicantId: userId },
        data: { coverLetter: null },
      });
      const resumeMedia = await tx.mediaAsset.findMany({
        where: { id: { in: resumeIds }, ownerUserId: userId },
        select: { storageKey: true },
      });
      storageKeys.push(...resumeMedia.map((m) => m.storageKey));
      await tx.mediaAsset.deleteMany({ where: { id: { in: resumeIds }, ownerUserId: userId } });
      // Raw verifier payloads (owner-only) go; the public result stays with the kept post.
      await tx.workVerification.updateMany({
        where: { post: { authorId: userId } },
        data: { stepOutputs: Prisma.DbNull },
      });
      await tx.user.update({
        where: { id: userId },
        data: {
          authSubject: `deleted_${userId}`,
          firstName: 'Deleted',
          lastName: 'User',
          username: null,
          primaryEmail: null,
          passwordHash: null,
          otpCodeHash: null,
          otpExpiresAt: null,
          otpSentAt: null,
          emailVerifiedAt: null,
          mobile: null,
          countryCode: null,
          avatarUrl: null,
          coverImageUrl: null,
          headline: null,
          pronouns: null,
          location: null,
          aboutMe: null,
          displayLanguage: null,
          journeyPoint: null,
          showOnlineStatus: false,
        },
      });
      await this.eventDispatcher.record(tx, deletionEvent);
      return true;
    });
    if (!purged) return { purged: false };

    this.logger.log(`Account purged: ${userId}`);
    await this.emitter.disconnectUser(userId).catch(() => 0);
    // Object deletion is best effort after commit: a leftover object has no
    // DB row pointing at it, so nothing can serve it again.
    const exportKeys = await this.storage.listKeys(`exports/${userId}/`).catch(() => []);
    for (const key of [...storageKeys, ...exportKeys]) {
      await this.storage.deleteObject(key).catch((err: unknown) => {
        this.logger.warn(`Purge: could not delete object for ${userId}: ${String(err)}`);
      });
    }
    return { purged: true };
  }

  /** Revoke only a session belonging to the authenticated account. */
  async revokeSession(sessionId: string, authSubject: string) {
    const user = await this.prisma.user.findUnique({
      where: { authSubject: authSubject },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('Account not found');
    const result = await this.prisma.userSession.updateMany({
      where: { id: sessionId, userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (result.count !== 1) throw new NotFoundException('Session not found');
    // The REST guard rejects the revoked token immediately; a socket that was
    // already connected with it must be dropped too or it keeps receiving
    // private events until it happens to reconnect.
    await this.emitter.disconnectUser(user.id, sessionId).catch(() => 0);
    return { revoked: true };
  }
}
