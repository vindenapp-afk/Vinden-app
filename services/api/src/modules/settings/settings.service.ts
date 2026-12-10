import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { UserPrivacySettings } from '@prisma/client';
import Redis from 'ioredis';
import { PrismaService } from '../../infra/db/prisma.service';
import {
  UpdateNotificationSettingsDto,
  UpdateInterestsDto,
  UpdateAccountDto,
  UpdatePrivacyDto,
  DEFAULT_PRIVACY,
} from './schemas/settings.schema';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { DelayedJobHelper } from '../../infra/queue/delayed-job.helper';
import { ACCOUNT_PURGE_JOB } from '../../infra/queue/job-names';
import { createDomainEvent } from '../../infra/events/event-factory';
import { CACHE_REDIS } from '../../infra/redis/redis.provider';
import { StorageService } from '../../infra/storage/storage.service';
import {
  EXPORT_LINK_SECONDS,
  exportInflightKey,
  exportLatestKey,
} from '../../domain/privacy/export-keys';
import { RealtimeEmitter } from '../../infra/realtime';

// Safety caps for lists the v1 API returns whole (no cursor). Far above
// realistic sizes, so responses are unchanged in practice; they stop one
// request from loading an unbounded table. Paginating these is a breaking
// change, proposed in docs/api/API-AUDIT.md (B4).
const MAX_LISTED_BLOCKS = 500;

/** 30-day grace window before the purge job fires (dev plan §C5). */
export const ACCOUNT_PURGE_DELAY_MS = 30 * 24 * 60 * 60 * 1000;

/** Deterministic jobId so cancel can remove the delayed purge (no colons). */
export const purgeJobId = (userId: string) => `purge-${userId}`;

/** Row (or absence of one) → the nested shape the Privacy screen renders. */
export function toPrivacyDto(row: UserPrivacySettings | null) {
  if (!row) return structuredClone(DEFAULT_PRIVACY) as unknown as PrivacyDto;
  return {
    showOnProfile: {
      email: row.showEmail,
      phone: row.showPhone,
      location: row.showLocation,
      school: row.showSchool,
      companies: row.showCompanies,
    },
    postsVisibility: row.postsVisibility,
    communityVisibility: row.communityVisibility,
    contactVisibility: row.contactVisibility,
  };
}

export type PrivacyDto = {
  showOnProfile: Record<'email' | 'phone' | 'location' | 'school' | 'companies', boolean>;
  postsVisibility: string;
  communityVisibility: string;
  contactVisibility: string;
};

@Injectable()
export class SettingsService {
  private readonly logger = new Logger(SettingsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly delayedJobs: DelayedJobHelper,
    @Inject(CACHE_REDIS) private readonly redis: Redis,
    private readonly emitter: RealtimeEmitter,
    private readonly storage: StorageService,
  ) {}

  async getNotificationSettings(userId: string) {
    // One database upsert avoids two first readers racing to insert the same
    // unique userId. A nonempty update lets Prisma use PostgreSQL's native
    // ON CONFLICT path; writing the same key preserves saved preferences.
    return this.prisma.userNotificationSettings.upsert({
      where: { userId },
      create: { userId },
      update: { userId },
    });
  }

  async updateNotificationSettings(userId: string, data: UpdateNotificationSettingsDto) {
    return this.prisma.userNotificationSettings.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  }

  async getInterests(userId: string) {
    const [topics, user] = await Promise.all([
      this.prisma.userTopic.findMany({
        where: { userId },
        select: { topicName: true },
        orderBy: { topicName: 'asc' },
      }),
      this.prisma.user.findUnique({ where: { id: userId }, select: { journeyPoint: true } }),
    ]);
    return { topics: topics.map((t) => t.topicName), journeyPoint: user?.journeyPoint ?? null };
  }

  /**
   * REPLACE, not append. The Communities & Feed screen sends the full selection
   * after the user deselects chips, so an additive createMany would make
   * deselection silently no-op. Delete-then-insert in one transaction.
   */
  async updateInterests(userId: string, data: UpdateInterestsDto) {
    const topics = [...new Set(data.topics.map((t) => t.trim()).filter(Boolean))];
    await this.prisma.$transaction([
      this.prisma.userTopic.deleteMany({ where: { userId } }),
      this.prisma.userTopic.createMany({
        data: topics.map((topicName) => ({ userId, topicName })),
        skipDuplicates: true,
      }),
    ]);
    return { success: true, topics };
  }

  async updateJourneyPoint(userId: string, journeyPoint: string) {
    await this.prisma.user.update({ where: { id: userId }, data: { journeyPoint } });
    return { success: true, journeyPoint };
  }

  // ---- Account ------------------------------------------------------------

  /** Email is read-only here (it is the login identity), echoed so the screen has a fallback. */
  async getAccount(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        primaryEmail: true,
        mobile: true,
        countryCode: true,
        displayLanguage: true,
        location: true,
      },
    });
    if (!user) throw new NotFoundException('user_not_found');
    return {
      email: user.primaryEmail,
      mobile: user.mobile,
      countryCode: user.countryCode,
      displayLanguage: user.displayLanguage,
      location: user.location,
    };
  }

  async updateAccount(userId: string, data: UpdateAccountDto) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data,
      select: {
        primaryEmail: true,
        mobile: true,
        countryCode: true,
        displayLanguage: true,
        location: true,
      },
    });
    return {
      email: user.primaryEmail,
      mobile: user.mobile,
      countryCode: user.countryCode,
      displayLanguage: user.displayLanguage,
      location: user.location,
    };
  }

  // ---- Privacy & Visibility -----------------------------------------------

  /**
   * No row ⇒ defaults (nothing newly hidden for users who never opened the
   * screen). Read-only, so we don't create the row here — only on write.
   */
  async getPrivacy(userId: string) {
    const row = await this.prisma.userPrivacySettings.findUnique({ where: { userId } });
    return toPrivacyDto(row);
  }

  async updatePrivacy(userId: string, data: UpdatePrivacyDto) {
    const s = data.showOnProfile ?? {};
    const patch = {
      ...(s.email !== undefined ? { showEmail: s.email } : {}),
      ...(s.phone !== undefined ? { showPhone: s.phone } : {}),
      ...(s.location !== undefined ? { showLocation: s.location } : {}),
      ...(s.school !== undefined ? { showSchool: s.school } : {}),
      ...(s.companies !== undefined ? { showCompanies: s.companies } : {}),
      ...(data.postsVisibility !== undefined ? { postsVisibility: data.postsVisibility } : {}),
      ...(data.communityVisibility !== undefined
        ? { communityVisibility: data.communityVisibility }
        : {}),
      ...(data.contactVisibility !== undefined
        ? { contactVisibility: data.contactVisibility }
        : {}),
    };
    const row = await this.prisma.userPrivacySettings.upsert({
      where: { userId },
      create: { userId, ...patch },
      update: patch,
    });
    return toPrivacyDto(row);
  }

  /** Block another user. Idempotent: blocking twice is a success. */
  async blockUser(userId: string, targetId: string) {
    if (userId === targetId) throw new ConflictException('Cannot block yourself');
    const target = await this.prisma.user.findFirst({
      where: { id: targetId, deletedAt: null },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('User not found');

    const event = createDomainEvent('user.blocked', 'User', targetId, userId, {});
    await this.prisma.$transaction(async (tx) => {
      const created = await tx.userBlock.createMany({
        data: [{ blockerId: userId, blockedId: targetId }],
        skipDuplicates: true,
      });
      if (created.count > 0) await this.dispatcher.record(tx, event);
    });
    await this.dispatcher.emit(event);
    return { success: true, state: 'blocked' };
  }

  async unblockUser(userId: string, targetId: string) {
    const removed = await this.prisma.userBlock.deleteMany({
      where: { blockerId: userId, blockedId: targetId },
    });
    if (removed.count === 0) throw new NotFoundException('Block not found');
    return { success: true };
  }

  async listBlocked(userId: string) {
    const rows = await this.prisma.userBlock.findMany({
      where: { blockerId: userId },
      select: { blockedId: true },
      orderBy: { createdAt: 'desc' },
      take: MAX_LISTED_BLOCKS,
    });
    const blockedIds = rows.map((r) => r.blockedId);
    if (blockedIds.length === 0) return { items: [] };

    const users = await this.prisma.user.findMany({
      where: { id: { in: blockedIds }, deletedAt: null },
      select: { id: true, firstName: true, lastName: true, headline: true, avatarUrl: true },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    return {
      items: blockedIds.flatMap((id) => {
        const u = byId.get(id);
        if (!u) return []; // deleted account — drop rather than render a ghost row
        return [
          {
            userId: u.id,
            name: [u.firstName, u.lastName].filter(Boolean).join(' ') || null,
            headline: u.headline,
            avatarUrl: u.avatarUrl,
          },
        ];
      }),
    };
  }

  async removeInterest(userId: string, topicName: string) {
    await this.prisma.userTopic.deleteMany({
      where: { userId, topicName },
    });
    return { success: true };
  }

  /**
   * Stage 10 (WS5.2) — the REAL export pipeline. Emits
   * `account.export_requested`, which the dispatcher routes to the EXPORTS
   * queue (ExportWorker: gather → S3 → presigned URL → export_ready
   * notification). One export in flight per user via a Redis NX lock (1h TTL
   * as the failure backstop; the worker clears it on success).
   */
  async exportAccountData(userId: string) {
    const lock = await this.redis.set(exportInflightKey(userId), '1', 'EX', 3600, 'NX');
    if (lock !== 'OK') {
      return {
        success: true,
        pending: true,
        message: 'An export is already being prepared. You will be notified when it is ready.',
      };
    }

    await this.dispatcher.emit(
      createDomainEvent('account.export_requested', 'user', userId, userId, { userId }),
    );
    return {
      success: true,
      pending: true,
      message: 'Export started. You will be notified when it is ready.',
    };
  }

  /**
   * Export status for the settings screen. A finished export (kept 24h) gets a
   * fresh 5-minute download link on every call; nothing long-lived is handed out.
   */
  async getAccountExport(userId: string) {
    const raw = await this.redis.get(exportLatestKey(userId));
    if (raw) {
      const latest = JSON.parse(raw) as { key: string; expiresAt: string };
      const url = await this.storage.generatePresignedGetUrl(latest.key, EXPORT_LINK_SECONDS);
      return { status: 'ready' as const, url, expiresAt: latest.expiresAt };
    }
    const inflight = await this.redis.exists(exportInflightKey(userId));
    return { status: inflight ? ('pending' as const) : ('none' as const) };
  }

  /**
   * Stage 10 (WS5.1) — schedules the REAL 30-day purge as a delayed SCHEDULER
   * job with a deterministic jobId so cancellation can remove it. The handler
   * (SchedulerWorker → IdentityService.purgeAccount) skip-guards on
   * accountStatus, so even a cancel that races the fire is a safe no-op.
   */
  async requestAccountDeletion(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        accountStatus: 'pending_deletion',
        deletedAt: new Date(),
      },
    });

    try {
      await this.delayedJobs.scheduleAt(
        ACCOUNT_PURGE_JOB,
        { userId },
        new Date(Date.now() + ACCOUNT_PURGE_DELAY_MS),
        purgeJobId(userId),
      );
    } catch (error) {
      // The SQL deletion request is durable; the hourly worker scans overdue
      // rows if the one-shot Redis enqueue fails.
      this.logger.warn(
        `Deletion enqueue deferred: ${error instanceof Error ? error.name : 'UnknownError'}`,
      );
    }
    // A pending-deletion account is rejected at handshake; drop sockets that are
    // already connected so it stops receiving live events immediately.
    await this.emitter.disconnectUser(userId).catch(() => 0);
    return { success: true, message: 'Account scheduled for deletion in 30 days.' };
  }

  async cancelAccountDeletion(userId: string) {
    const updated = await this.prisma.user.updateMany({
      where: { id: userId, accountStatus: 'pending_deletion' },
      data: {
        accountStatus: 'active',
        deletedAt: null,
      },
    });
    if (updated.count !== 1) {
      throw new ConflictException('Account deletion can no longer be cancelled.');
    }
    // A fired job is harmless now: purge claims only pending_deletion rows.
    try {
      await this.delayedJobs.cancel(purgeJobId(userId));
    } catch (error) {
      // An uncancelled job cannot purge a row that is active again.
      this.logger.warn(
        `Deletion job cleanup deferred: ${error instanceof Error ? error.name : 'UnknownError'}`,
      );
    }
    return { success: true, message: 'Account deletion cancelled.' };
  }
}
