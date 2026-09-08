import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';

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
 * (now stateless) session endpoints.
 */
@Injectable()
export class IdentityService {
  private readonly logger = new Logger(IdentityService.name);

  constructor(
    private prisma: PrismaService,
    private eventDispatcher: EventDispatcher,
  ) {}

  /**
   * Returns the routing decision for a user.
   * Called by GET /auth/me after Clerk sign-in to determine navigation.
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

  /**
   * Powers Settings → Security → Active Sessions. Local JWTs are stateless —
   * there is no per-device session store yet — so this is always empty.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async listSessions(_clerkUserId: string) {
    return { sessions: [] };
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
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.accountStatus !== 'pending_deletion') {
      this.logger.log(`Purge skipped for ${userId} — not pending deletion`);
      return { purged: false };
    }

    // Local auth is stateless (no external identity provider to notify) — the
    // token stops working the moment the user row below is anonymized.
    // 1. One transaction: hard-delete private/relationship rows, then
    //    anonymize the user row itself (authored content survives, actorless).
    await this.prisma.$transaction([
      this.prisma.identity.deleteMany({ where: { userId } }),
      this.prisma.userDevice.deleteMany({ where: { userId } }),
      this.prisma.userRecentSearch.deleteMany({ where: { userId } }),
      this.prisma.userTopic.deleteMany({ where: { userId } }),
      this.prisma.userNotificationSettings.deleteMany({ where: { userId } }),
      this.prisma.notification.deleteMany({ where: { recipientId: userId } }),
      this.prisma.postSave.deleteMany({ where: { userId } }),
      this.prisma.eventSave.deleteMany({ where: { userId } }),
      this.prisma.jobSave.deleteMany({ where: { userId } }),
      this.prisma.jobHide.deleteMany({ where: { userId } }),
      this.prisma.userConnection.deleteMany({
        where: { OR: [{ userId }, { connectionId: userId }] },
      }),
      this.prisma.workVouch.deleteMany({ where: { voucherId: userId } }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          firstName: 'Deleted',
          lastName: 'User',
          username: null,
          primaryEmail: null,
          avatarUrl: null,
          coverImageUrl: null,
          headline: null,
          pronouns: null,
          location: null,
          aboutMe: null,
          showOnlineStatus: false,
          deletedAt: user.deletedAt ?? new Date(),
        },
      }),
    ]);

    await this.eventDispatcher.emit(
      createDomainEvent('user.deleted', 'user', userId, null, { userId }),
    );

    this.logger.log(`Account purged: ${userId}`);
    return { purged: true };
  }

  /**
   * Powers Settings → Security → Revoke Device. Local JWTs are stateless, so
   * there is no per-device session to revoke — this is a no-op that keeps the
   * endpoint contract stable for the client.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async revokeSession(_sessionId: string, _clerkUserId: string) {
    return { revoked: true };
  }
}
