import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  UnprocessableEntityException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma, CommunityMemberRole } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { withTransaction } from '../../infra/db/transaction.helper';
import { acquireCommunityRolesLock, ROLE_CAPS } from '../../infra/db/community-lock.helper';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { generateId } from '../../infra/db/id.helper';

// Safety caps for lists the v1 API returns whole (no cursor). Far above
// realistic sizes, so responses are unchanged in practice; they stop one
// request from loading an unbounded table. Paginating these is a breaking
// change, proposed in docs/api/API-AUDIT.md (B4).
const MAX_LISTED_JOIN_REQUESTS = 200;

/** Admin ⊃ Moderator ⊃ Analyst ⊃ member — a linear rank makes the panel matrix a compare. */
export const ROLE_RANK: Record<CommunityMemberRole, number> = {
  member: 0,
  analyst: 1,
  moderator: 2,
  admin: 3,
};

type Tx = Prisma.TransactionClient;

@Injectable()
export class MembershipService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
  ) {}

  // ---- Role checks -------------------------------------------------------

  async getMembership(communityId: string, userId: string) {
    return this.prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
    });
  }

  /**
   * Contextual authorization (arch §15.2): active membership + rank ≥ min.
   * Loaded fresh per request — "role changed mid-session → refresh state" is
   * automatic (no caching anywhere).
   */
  async assertCommunityRole(
    communityId: string,
    userId: string,
    minRole: CommunityMemberRole,
  ): Promise<void> {
    const m = await this.getMembership(communityId, userId);
    if (!m || m.status !== 'active') {
      throw new ForbiddenException('You are not an active member of this community');
    }
    if (ROLE_RANK[m.role] < ROLE_RANK[minRole]) {
      throw new ForbiddenException(`Requires ${minRole} role in this community`);
    }
  }

  async listJoinRequests(communityId: string) {
    const requests = await this.prisma.communityJoinRequest.findMany({
      where: { communityId, status: 'pending' },
      orderBy: { createdAt: 'asc' },
      take: MAX_LISTED_JOIN_REQUESTS,
    });
    // The join request has no user relation; load the requesters in one query
    // so the moderator sees who is asking (same fields as the member list).
    const users = await this.prisma.user.findMany({
      where: { id: { in: requests.map((r) => r.userId) } },
      select: {
        id: true,
        username: true,
        firstName: true,
        lastName: true,
        avatarUrl: true,
        headline: true,
      },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    return {
      requests: requests.map((r) => ({
        requestId: r.id,
        userId: r.userId,
        createdAt: r.createdAt,
        user: byId.get(r.userId) ?? null,
      })),
    };
  }

  async listAdminIds(communityId: string): Promise<string[]> {
    const rows = await this.prisma.communityMember.findMany({
      where: { communityId, role: 'admin', status: 'active' },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  // ---- Role-cap primitives (run inside the advisory-lock transaction) ----

  private async roleCounts(tx: Tx, communityId: string): Promise<Record<string, number>> {
    const rows = await tx.communityMember.groupBy({
      by: ['role'],
      where: { communityId, status: 'active' },
      _count: { _all: true },
    });
    const counts: Record<string, number> = { admin: 0, moderator: 0, analyst: 0, member: 0 };
    for (const r of rows) counts[r.role] = r._count._all;
    return counts;
  }

  private assertCaps(counts: Record<string, number>): void {
    if (counts.admin < 1) {
      throw new ConflictException('A community must always have at least one admin');
    }
    for (const role of ['admin', 'moderator', 'analyst'] as const) {
      if (counts[role] > ROLE_CAPS[role]) {
        throw new UnprocessableEntityException(
          `Role cap exceeded: at most ${ROLE_CAPS[role]} ${role}s per community`,
        );
      }
    }
  }

  // ---- Role management (admin only; caller pre-authorized by controller) --

  /**
   * Atomic role-set save behind the panel's save/discard UX. Computes the diff
   * vs current membership, applies inside one advisory-locked transaction, then
   * re-asserts caps + ≥1 admin. All-or-nothing.
   */
  async setRoles(
    communityId: string,
    assignments: { userId: string; role: CommunityMemberRole }[],
  ): Promise<{ changed: number }> {
    await this.assertCommunityExists(communityId);
    const changedUsers = await withTransaction(this.prisma, async (tx) => {
      await acquireCommunityRolesLock(tx, communityId);
      const changed: { userId: string; role: CommunityMemberRole }[] = [];
      for (const a of assignments) {
        const existing = await tx.communityMember.findUnique({
          where: { communityId_userId: { communityId, userId: a.userId } },
        });
        if (!existing || existing.status !== 'active') {
          throw new UnprocessableEntityException(
            `User ${a.userId} is not an active member of this community`,
          );
        }
        if (existing.role !== a.role) {
          await tx.communityMember.update({
            where: { communityId_userId: { communityId, userId: a.userId } },
            data: { role: a.role },
          });
          changed.push({ userId: a.userId, role: a.role });
        }
      }
      this.assertCaps(await this.roleCounts(tx, communityId));
      return changed;
    });

    for (const c of changedUsers) {
      await this.emitRoleChanged(communityId, c.userId, c.role);
    }
    return { changed: changedUsers.length };
  }

  async setMemberRole(
    communityId: string,
    targetUserId: string,
    role: CommunityMemberRole,
  ): Promise<void> {
    await this.assertCommunityExists(communityId);
    await withTransaction(this.prisma, async (tx) => {
      await acquireCommunityRolesLock(tx, communityId);
      const existing = await tx.communityMember.findUnique({
        where: { communityId_userId: { communityId, userId: targetUserId } },
      });
      if (!existing || existing.status !== 'active') {
        throw new UnprocessableEntityException('Target is not an active member');
      }
      if (existing.role === role) return;
      // Block demoting the last admin.
      if (existing.role === 'admin' && role !== 'admin') {
        await this.assertNotLastAdmin(tx, communityId);
      }
      await tx.communityMember.update({
        where: { communityId_userId: { communityId, userId: targetUserId } },
        data: { role },
      });
      this.assertCaps(await this.roleCounts(tx, communityId));
    });
    await this.emitRoleChanged(communityId, targetUserId, role);
  }

  async setApprovedPoster(
    communityId: string,
    targetUserId: string,
    isApprovedPoster: boolean,
  ): Promise<void> {
    const existing = await this.getMembership(communityId, targetUserId);
    if (!existing || existing.status !== 'active') {
      throw new UnprocessableEntityException('Target is not an active member');
    }
    await this.prisma.communityMember.update({
      where: { communityId_userId: { communityId, userId: targetUserId } },
      data: { isApprovedPoster },
    });
  }

  // ---- Join / leave ------------------------------------------------------

  /**
   * Public → instant member. Private → pending join request (admins notified).
   * Idempotent for an existing active member; banned users rejected.
   */
  async join(
    userId: string,
    communityId: string,
  ): Promise<{ status: 'joined' | 'already_member' | 'requested' }> {
    const community = await this.requireCommunity(communityId);
    const existing = await this.getMembership(communityId, userId);
    if (existing?.status === 'banned') {
      throw new ForbiddenException('You are banned from this community');
    }
    if (existing?.status === 'active') return { status: 'already_member' };

    if (community.visibility === 'public') {
      await withTransaction(this.prisma, async (tx) => {
        await tx.communityMember.create({
          data: { communityId, userId, role: 'member', status: 'active' },
        });
        await tx.community.update({
          where: { id: communityId },
          data: { memberCount: { increment: 1 } },
        });
      });
      await this.dispatcher.emit(
        createDomainEvent('community.joined', 'Community', communityId, userId, {
          communityId,
          communityName: community.name,
        }),
      );
      return { status: 'joined' };
    }

    // Private → upsert a pending request (partial unique makes retries idempotent).
    const existingReq = await this.prisma.communityJoinRequest.findFirst({
      where: { communityId, userId, status: 'pending' },
    });
    if (!existingReq) {
      const requestId = generateId();
      try {
        await this.prisma.communityJoinRequest.create({
          data: { id: requestId, communityId, userId, status: 'pending' },
        });
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'))
          throw err;
      }
      const adminIds = await this.listAdminIds(communityId);
      await this.dispatcher.emit(
        createDomainEvent('community.join_requested', 'Community', communityId, userId, {
          communityId,
          communityName: community.name,
          adminIds,
          requestId,
        }),
      );
    }
    return { status: 'requested' };
  }

  async approveJoinRequest(actorId: string, communityId: string, requestId: string): Promise<void> {
    const community = await this.requireCommunity(communityId);
    const req = await this.prisma.communityJoinRequest.findUnique({ where: { id: requestId } });
    if (!req || req.communityId !== communityId) throw new NotFoundException('Request not found');
    if (req.status !== 'pending') throw new ConflictException('Request already decided');

    await withTransaction(this.prisma, async (tx) => {
      // Guarded on `pending`: of two admins deciding at once, the second gets
      // 409 instead of a duplicate-member 500 or a double member count.
      const decided = await tx.communityJoinRequest.updateMany({
        where: { id: requestId, status: 'pending' },
        data: { status: 'approved', decidedBy: actorId, decidedAt: new Date() },
      });
      if (decided.count !== 1) throw new ConflictException('Request already decided');
      const existing = await tx.communityMember.findUnique({
        where: { communityId_userId: { communityId, userId: req.userId } },
      });
      if (existing?.status === 'banned') {
        throw new ForbiddenException('User is banned from this community');
      }
      if (!existing) {
        await tx.communityMember.create({
          data: { communityId, userId: req.userId, role: 'member', status: 'active' },
        });
        await tx.community.update({
          where: { id: communityId },
          data: { memberCount: { increment: 1 } },
        });
      }
    });

    await this.dispatcher.emit(
      createDomainEvent('community.joined', 'Community', communityId, req.userId, {
        communityId,
        communityName: community.name,
      }),
    );
    await this.dispatcher.emit(
      createDomainEvent('community.join_approved', 'Community', communityId, actorId, {
        communityId,
        communityName: community.name,
        targetUserId: req.userId,
      }),
    );
  }

  async declineJoinRequest(actorId: string, communityId: string, requestId: string): Promise<void> {
    const req = await this.prisma.communityJoinRequest.findUnique({ where: { id: requestId } });
    if (!req || req.communityId !== communityId) throw new NotFoundException('Request not found');
    if (req.status !== 'pending') throw new ConflictException('Request already decided');
    const community = await this.requireCommunity(communityId);
    const decided = await this.prisma.communityJoinRequest.updateMany({
      where: { id: requestId, status: 'pending' },
      data: { status: 'declined', decidedBy: actorId, decidedAt: new Date() },
    });
    if (decided.count !== 1) throw new ConflictException('Request already decided');
    await this.dispatcher.emit(
      createDomainEvent('community.join_declined', 'Community', communityId, actorId, {
        communityId,
        communityName: community.name,
        targetUserId: req.userId,
      }),
    );
  }

  /**
   * Leave. The only admin can never leave, because there is no way back in:
   * `join()` always grants `member`, and nothing consults `created_by`, so an
   * admin who leaves loses control of their own community permanently. Two
   * distinct 409s tell them what to do instead:
   *   - other members remain  → `must_transfer_admin` (hand admin over first)
   *   - sole member           → `must_delete_community` (DELETE /communities/:id)
   *
   * Stage 5 (implementation_plan_stage5.md §481) originally allowed the sole
   * member to leave, which left the community alive with zero members and no
   * admin — unadministrable, and still listed in Discover if public. Changed
   * 2026-07-20 after that state was hit in dev.
   */
  async leave(userId: string, communityId: string, reason?: string): Promise<void> {
    const community = await this.requireCommunity(communityId);
    const membership = await this.getMembership(communityId, userId);
    if (!membership || membership.status !== 'active') {
      throw new BadRequestException('You are not an active member of this community');
    }

    await withTransaction(this.prisma, async (tx) => {
      await acquireCommunityRolesLock(tx, communityId);
      if (membership.role === 'admin') {
        const counts = await this.roleCounts(tx, communityId);
        const totalActive = counts.admin + counts.moderator + counts.analyst + counts.member;
        if (counts.admin === 1) {
          throw new ConflictException(
            totalActive > 1 ? 'must_transfer_admin' : 'must_delete_community',
          );
        }
      }
      await tx.communityMember.delete({
        where: { communityId_userId: { communityId, userId } },
      });
      await tx.community.update({
        where: { id: communityId },
        data: { memberCount: { decrement: 1 } },
      });
    });

    await this.dispatcher.emit(
      createDomainEvent('community.left', 'Community', communityId, userId, {
        communityId,
        communityName: community.name,
        reason,
      }),
    );
  }

  // ---- Ban / unban / remove ---------------------------------------------

  async ban(actorId: string, communityId: string, targetUserId: string): Promise<void> {
    await this.mutateMemberRemoval(communityId, targetUserId, 'ban');
    await this.emitMemberEvent('community.member_banned', communityId, actorId, targetUserId);
  }

  async remove(actorId: string, communityId: string, targetUserId: string): Promise<void> {
    await this.mutateMemberRemoval(communityId, targetUserId, 'remove');
    await this.emitMemberEvent('community.member_removed', communityId, actorId, targetUserId);
  }

  async unban(actorId: string, communityId: string, targetUserId: string): Promise<void> {
    const existing = await this.getMembership(communityId, targetUserId);
    if (!existing || existing.status !== 'banned') {
      throw new BadRequestException('Target is not banned');
    }
    // Unban = delete the banned row; the user may rejoin via the normal flow.
    await this.prisma.communityMember.delete({
      where: { communityId_userId: { communityId, userId: targetUserId } },
    });
    await this.emitMemberEvent('community.member_unbanned', communityId, actorId, targetUserId);
  }

  private async mutateMemberRemoval(
    communityId: string,
    targetUserId: string,
    mode: 'ban' | 'remove',
  ): Promise<void> {
    await this.requireCommunity(communityId);
    await withTransaction(this.prisma, async (tx) => {
      await acquireCommunityRolesLock(tx, communityId);
      const existing = await tx.communityMember.findUnique({
        where: { communityId_userId: { communityId, userId: targetUserId } },
      });
      if (!existing || existing.status !== 'active') {
        throw new BadRequestException('Target is not an active member');
      }
      if (existing.role === 'admin') {
        await this.assertNotLastAdmin(tx, communityId);
      }
      if (mode === 'ban') {
        await tx.communityMember.update({
          where: { communityId_userId: { communityId, userId: targetUserId } },
          data: { status: 'banned', role: 'member' },
        });
      } else {
        await tx.communityMember.delete({
          where: { communityId_userId: { communityId, userId: targetUserId } },
        });
      }
      await tx.community.update({
        where: { id: communityId },
        data: { memberCount: { decrement: 1 } },
      });
    });
  }

  private async assertNotLastAdmin(tx: Tx, communityId: string): Promise<void> {
    const admins = await tx.communityMember.count({
      where: { communityId, role: 'admin', status: 'active' },
    });
    if (admins <= 1) {
      throw new ConflictException('Cannot remove the last admin; transfer or demote first');
    }
  }

  // ---- Helpers -----------------------------------------------------------

  private async emitRoleChanged(
    communityId: string,
    targetUserId: string,
    role: CommunityMemberRole,
  ): Promise<void> {
    const community = await this.prisma.community.findUnique({
      where: { id: communityId },
      select: { name: true },
    });
    await this.dispatcher.emit(
      createDomainEvent('community.role_changed', 'Community', communityId, targetUserId, {
        communityId,
        communityName: community?.name,
        targetUserId,
        role,
      }),
    );
  }

  private async emitMemberEvent(
    type: 'community.member_banned' | 'community.member_removed' | 'community.member_unbanned',
    communityId: string,
    actorId: string,
    targetUserId: string,
  ): Promise<void> {
    const community = await this.prisma.community.findUnique({
      where: { id: communityId },
      select: { name: true },
    });
    await this.dispatcher.emit(
      createDomainEvent(type, 'Community', communityId, actorId, {
        communityId,
        communityName: community?.name,
        targetUserId,
      }),
    );
  }

  private async requireCommunity(communityId: string) {
    const community = await this.prisma.community.findFirst({
      where: { id: communityId, deletedAt: null },
    });
    if (!community) throw new NotFoundException('Community not found');
    return community;
  }

  private async assertCommunityExists(communityId: string): Promise<void> {
    await this.requireCommunity(communityId);
  }
}
