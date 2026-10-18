import {
  Injectable,
  NotFoundException,
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CommunityMemberRole } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { withTransaction } from '../../lib/db/transaction.helper';
import { ROLE_CAPS } from '../../lib/db/community-lock.helper';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { generateId } from '../../lib/db/id.helper';
import { StorageService } from '../../lib/storage/storage.service';
import { MembershipService } from './membership.service';
import { CreateCommunityInput, UpdateCommunityInput } from './schemas/community.schema';

// Safety caps for lists the v1 API returns whole (no cursor). Far above
// realistic sizes, so responses are unchanged in practice; they stop one
// request from loading an unbounded table. Paginating these is a breaking
// change, proposed in docs/api/API-AUDIT.md (B4).
const MAX_MY_COMMUNITIES = 500;
const MAX_RECOMMENDED_COMMUNITIES = 100;

@Injectable()
export class CommunitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly membership: MembershipService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Resolve community icon/cover media ids to display urls in one batched
   * lookup. Derived from storage_key rather than the stored cdn_url — same
   * reasoning as FeedService.mediaUrls: cdn_url is frozen at presign time and
   * rots when the origin host changes.
   */
  private async mediaUrls(ids: (string | null)[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((i): i is string => !!i))];
    const out = new Map<string, string>();
    if (unique.length === 0) return out;
    const assets = await this.prisma.mediaAsset.findMany({
      where: { id: { in: unique } },
      select: { id: true, storageKey: true },
    });
    for (const a of assets) out.set(a.id, this.storage.getCdnUrl(a.storageKey));
    return out;
  }

  // ---- Create ------------------------------------------------------------

  async create(userId: string, dto: CreateCommunityInput) {
    if (dto.profileMediaId)
      await this.assertOwnedReadyMedia(userId, dto.profileMediaId, 'community_icon');
    if (dto.coverMediaId)
      await this.assertOwnedReadyMedia(userId, dto.coverMediaId, 'community_cover');

    const assignments = dto.roleAssignments ?? [];
    this.assertCreateCaps(userId, assignments);
    await this.assertAssigneesExist(assignments.map((a) => a.userId));

    const id = generateId();
    await withTransaction(this.prisma, async (tx) => {
      await tx.community.create({
        data: {
          id,
          name: dto.name,
          description: dto.description ?? null,
          category: dto.category ?? null,
          visibility: dto.visibility,
          postingAccess: dto.postingAccess,
          profileMediaId: dto.profileMediaId ?? null,
          coverMediaId: dto.coverMediaId ?? null,
          eventsEnabled: dto.eventsEnabled ?? true,
          eventAccess: dto.eventAccess ?? 'everyone',
          discussionsEnabled: dto.discussionsEnabled ?? true,
          discussionAccess: dto.discussionAccess ?? 'everyone',
          isRecommended: false,
          createdBy: userId,
          memberCount: 0, // set below once members are inserted
        },
      });

      // Creator → admin; role-assignees become members with their role.
      const memberRows = new Map<string, CommunityMemberRole>();
      memberRows.set(userId, 'admin');
      for (const a of assignments) {
        if (a.userId === userId) continue; // creator stays admin
        memberRows.set(a.userId, a.role);
      }
      for (const [memberId, role] of memberRows) {
        await tx.communityMember.create({
          data: { communityId: id, userId: memberId, role, status: 'active' },
        });
      }
      await tx.community.update({
        where: { id },
        data: { memberCount: memberRows.size },
      });

      if (dto.tags?.length) {
        await tx.communityTag.createMany({
          data: [...new Set(dto.tags)].map((tag) => ({ communityId: id, tag })),
          skipDuplicates: true,
        });
      }
      if (dto.guidelines?.length) {
        await tx.communityGuideline.createMany({
          data: dto.guidelines.map((text, ordinal) => ({ communityId: id, ordinal, text })),
        });
      }
    });

    await this.dispatcher.emit(
      createDomainEvent('community.created', 'Community', id, userId, {
        communityId: id,
        communityName: dto.name,
      }),
    );
    // community.joined for each role-assignee (not the creator) so activity/analytics reflect membership.
    for (const [memberId] of new Map(assignments.map((a) => [a.userId, a.role]))) {
      if (memberId === userId) continue;
      await this.dispatcher.emit(
        createDomainEvent('community.joined', 'Community', id, memberId, {
          communityId: id,
          communityName: dto.name,
        }),
      );
    }

    const warning = await this.duplicateNameWarning(dto.name, id);
    return { communityId: id, ...(warning ? { warning } : {}) };
  }

  private assertCreateCaps(
    creatorId: string,
    assignments: { userId: string; role: CommunityMemberRole }[],
  ): void {
    const counts: Record<string, number> = { admin: 1, moderator: 0, analyst: 0, member: 0 };
    for (const a of assignments) {
      if (a.userId === creatorId) continue;
      counts[a.role] = (counts[a.role] ?? 0) + 1;
    }
    for (const role of ['admin', 'moderator', 'analyst'] as const) {
      if (counts[role] > ROLE_CAPS[role]) {
        throw new UnprocessableEntityException(
          `Role cap exceeded: at most ${ROLE_CAPS[role]} ${role}s per community`,
        );
      }
    }
  }

  /**
   * Join passthrough exposed on the barrel so OnboardingService can delegate
   * the "Join Communities" step here (WS4.6) without importing MembershipService.
   */
  async join(userId: string, communityId: string) {
    return this.membership.join(userId, communityId);
  }

  // ---- Read surface ------------------------------------------------------

  /**
   * Discover — every public community, curated picks first. `isRecommended` is a
   * ranking boost, NOT a filter: it is only ever written `false` (see create()),
   * so filtering on it froze this list to whatever the seed marked and a
   * user-created community could never appear. Private communities are excluded
   * entirely — they are reachable by invite only, so listing them here would leak
   * their existence. Communities the viewer already belongs to are marked with
   * `isMember` rather than dropped, so the card can render a joined state.
   */
  async listRecommended(userId: string) {
    const rows = await this.prisma.community.findMany({
      where: { visibility: 'public', deletedAt: null },
      orderBy: [{ isRecommended: 'desc' }, { memberCount: 'desc' }, { createdAt: 'desc' }],
      take: MAX_RECOMMENDED_COMMUNITIES,
    });
    const memberships = await this.prisma.communityMember.findMany({
      where: { userId, communityId: { in: rows.map((r) => r.id) }, status: 'active' },
      select: { communityId: true },
    });
    const memberSet = new Set(memberships.map((m) => m.communityId));
    // Icon *and* cover: the card renders both. Safe here because this list is
    // public-only (see the visibility filter above) — the cover is withheld
    // only on the redacted card a non-member gets for a private community.
    const urls = await this.mediaUrls(rows.flatMap((c) => [c.profileMediaId, c.coverMediaId]));
    return {
      communities: rows.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        visibility: c.visibility,
        memberCount: c.memberCount,
        profileMediaId: c.profileMediaId,
        coverMediaId: c.coverMediaId,
        profileUrl: c.profileMediaId ? (urls.get(c.profileMediaId) ?? null) : null,
        coverUrl: c.coverMediaId ? (urls.get(c.coverMediaId) ?? null) : null,
        isMember: memberSet.has(c.id),
      })),
    };
  }

  async listMine(userId: string) {
    const memberships = await this.prisma.communityMember.findMany({
      where: { userId, status: 'active', community: { deletedAt: null } },
      include: { community: true },
      orderBy: { joinedAt: 'desc' },
      take: MAX_MY_COMMUNITIES,
    });
    // Icon *and* cover — the viewer is an active member of every row here.
    const urls = await this.mediaUrls(
      memberships.flatMap((m) => [m.community.profileMediaId, m.community.coverMediaId]),
    );
    return {
      communities: memberships.map((m) => ({
        id: m.community.id,
        name: m.community.name,
        description: m.community.description,
        visibility: m.community.visibility,
        memberCount: m.community.memberCount,
        profileMediaId: m.community.profileMediaId,
        coverMediaId: m.community.coverMediaId,
        profileUrl: m.community.profileMediaId
          ? (urls.get(m.community.profileMediaId) ?? null)
          : null,
        coverUrl: m.community.coverMediaId
          ? (urls.get(m.community.coverMediaId) ?? null)
          : null,
        role: m.role,
      })),
    };
  }

  async getDetail(userId: string, communityId: string) {
    const community = await this.prisma.community.findFirst({
      where: { id: communityId, deletedAt: null },
    });
    if (!community) throw new NotFoundException('Community not found');

    const myMembership = await this.membership.getMembership(communityId, userId);
    const isActiveMember = myMembership?.status === 'active';

    // Private + non-member ⇒ limited discovery card only.
    if (community.visibility === 'private' && !isActiveMember) {
      const pendingReq = await this.prisma.communityJoinRequest.findFirst({
        where: { communityId, userId, status: 'pending' },
      });
      const limitedUrls = await this.mediaUrls([community.profileMediaId]);
      return {
        id: community.id,
        name: community.name,
        description: community.description,
        visibility: community.visibility,
        memberCount: community.memberCount,
        profileMediaId: community.profileMediaId,
        // Icon only — the cover is inside-the-community content, not part of
        // the redacted discovery card a non-member is allowed to see.
        profileUrl: community.profileMediaId
          ? (limitedUrls.get(community.profileMediaId) ?? null)
          : null,
        limited: true,
        joinRequestPending: !!pendingReq,
      };
    }

    const [tags, guidelines, admins, pendingInvite, pendingReq, fullUrls] = await Promise.all([
      this.prisma.communityTag.findMany({ where: { communityId }, select: { tag: true } }),
      this.prisma.communityGuideline.findMany({
        where: { communityId },
        orderBy: { ordinal: 'asc' },
      }),
      this.prisma.communityMember.findMany({
        where: { communityId, role: 'admin', status: 'active' },
        select: { userId: true },
      }),
      this.prisma.communityInvite.findFirst({
        where: { communityId, inviteeId: userId, status: 'pending' },
      }),
      this.prisma.communityJoinRequest.findFirst({
        where: { communityId, userId, status: 'pending' },
      }),
      this.mediaUrls([community.profileMediaId, community.coverMediaId]),
    ]);

    return {
      id: community.id,
      name: community.name,
      description: community.description,
      category: community.category,
      visibility: community.visibility,
      postingAccess: community.postingAccess,
      eventsEnabled: community.eventsEnabled,
      eventAccess: community.eventAccess,
      discussionsEnabled: community.discussionsEnabled,
      discussionAccess: community.discussionAccess,
      memberCount: community.memberCount,
      profileMediaId: community.profileMediaId,
      coverMediaId: community.coverMediaId,
      profileUrl: community.profileMediaId
        ? (fullUrls.get(community.profileMediaId) ?? null)
        : null,
      coverUrl: community.coverMediaId ? (fullUrls.get(community.coverMediaId) ?? null) : null,
      createdBy: community.createdBy,
      tags: tags.map((t) => t.tag),
      guidelines: guidelines.map((g) => ({ ordinal: g.ordinal, text: g.text })),
      adminIds: admins.map((a) => a.userId),
      myMembership: myMembership
        ? {
            role: myMembership.role,
            status: myMembership.status,
            isApprovedPoster: myMembership.isApprovedPoster,
          }
        : null,
      pendingInvite: pendingInvite ? { inviteId: pendingInvite.id } : null,
      joinRequestPending: !!pendingReq,
    };
  }

  async listMembers(
    userId: string,
    communityId: string,
    query: { role?: CommunityMemberRole; cursor?: string; limit: number },
  ) {
    const community = await this.prisma.community.findFirst({
      where: { id: communityId, deletedAt: null },
      select: { visibility: true },
    });
    if (!community) throw new NotFoundException('Community not found');
    if (community.visibility === 'private') {
      await this.membership.assertCommunityRole(communityId, userId, 'member');
    }

    const cursor = this.decodeMemberCursor(query.cursor);
    const rows = await this.prisma.communityMember.findMany({
      where: {
        communityId,
        status: 'active',
        ...(query.role ? { role: query.role } : {}),
        ...(cursor
          ? {
              OR: [
                { joinedAt: { lt: cursor.joinedAt } },
                { joinedAt: cursor.joinedAt, userId: { lt: cursor.userId } },
              ],
            }
          : {}),
      },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            avatarUrl: true,
            headline: true,
          },
        },
      },
      orderBy: [{ joinedAt: 'desc' }, { userId: 'desc' }],
      take: query.limit + 1,
    });

    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      members: page.map((m) => ({
        role: m.role,
        isApprovedPoster: m.isApprovedPoster,
        joinedAt: m.joinedAt,
        user: m.user,
      })),
      nextCursor: hasMore && last ? this.encodeMemberCursor(last.joinedAt, last.userId) : null,
    };
  }

  /** WS6.3 gate: public feed is open; private requires active membership. */
  async assertFeedReadable(userId: string, communityId: string): Promise<void> {
    const community = await this.prisma.community.findFirst({
      where: { id: communityId, deletedAt: null },
      select: { visibility: true },
    });
    if (!community) throw new NotFoundException('Community not found');
    if (community.visibility === 'private') {
      await this.membership.assertCommunityRole(communityId, userId, 'member');
    }
  }

  // ---- Admin edit --------------------------------------------------------

  async update(userId: string, communityId: string, dto: UpdateCommunityInput) {
    await this.membership.assertCommunityRole(communityId, userId, 'admin');
    if (dto.profileMediaId)
      await this.assertOwnedReadyMedia(userId, dto.profileMediaId, 'community_icon');
    if (dto.coverMediaId)
      await this.assertOwnedReadyMedia(userId, dto.coverMediaId, 'community_cover');

    await this.prisma.community.update({
      where: { id: communityId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.visibility !== undefined ? { visibility: dto.visibility } : {}),
        ...(dto.postingAccess !== undefined ? { postingAccess: dto.postingAccess } : {}),
        ...(dto.profileMediaId !== undefined ? { profileMediaId: dto.profileMediaId } : {}),
        ...(dto.coverMediaId !== undefined ? { coverMediaId: dto.coverMediaId } : {}),
        ...(dto.eventsEnabled !== undefined ? { eventsEnabled: dto.eventsEnabled } : {}),
        ...(dto.eventAccess !== undefined ? { eventAccess: dto.eventAccess } : {}),
        ...(dto.discussionsEnabled !== undefined
          ? { discussionsEnabled: dto.discussionsEnabled }
          : {}),
        ...(dto.discussionAccess !== undefined ? { discussionAccess: dto.discussionAccess } : {}),
      },
    });
    await this.dispatcher.emit(
      createDomainEvent('community.updated', 'Community', communityId, userId, { communityId }),
    );
    const warning = dto.name ? await this.duplicateNameWarning(dto.name, communityId) : undefined;
    return { ok: true, ...(warning ? { warning } : {}) };
  }

  async setGuidelines(userId: string, communityId: string, guidelines: string[]) {
    await this.membership.assertCommunityRole(communityId, userId, 'admin');
    await withTransaction(this.prisma, async (tx) => {
      await tx.communityGuideline.deleteMany({ where: { communityId } });
      if (guidelines.length) {
        await tx.communityGuideline.createMany({
          data: guidelines.map((text, ordinal) => ({ communityId, ordinal, text })),
        });
      }
    });
    return { ok: true };
  }

  async setTags(userId: string, communityId: string, tags: string[]) {
    await this.membership.assertCommunityRole(communityId, userId, 'admin');
    const deduped = [...new Set(tags)];
    await withTransaction(this.prisma, async (tx) => {
      await tx.communityTag.deleteMany({ where: { communityId } });
      if (deduped.length) {
        await tx.communityTag.createMany({
          data: deduped.map((tag) => ({ communityId, tag })),
          skipDuplicates: true,
        });
      }
    });
    return { ok: true };
  }

  async softDelete(userId: string, communityId: string) {
    await this.membership.assertCommunityRole(communityId, userId, 'admin');
    await this.prisma.community.update({
      where: { id: communityId },
      data: { deletedAt: new Date() },
    });
    await this.dispatcher.emit(
      createDomainEvent('community.deleted', 'Community', communityId, userId, { communityId }),
    );
    return { ok: true };
  }

  // ---- Helpers -----------------------------------------------------------

  private async duplicateNameWarning(name: string, selfId: string): Promise<string | undefined> {
    const dup = await this.prisma.community.findFirst({
      where: { name, deletedAt: null, id: { not: selfId } },
      select: { id: true },
    });
    return dup ? 'A community with this name already exists' : undefined;
  }

  private async assertAssigneesExist(userIds: string[]): Promise<void> {
    if (!userIds.length) return;
    const ids = [...new Set(userIds)];
    const found = await this.prisma.user.count({
      where: { id: { in: ids }, deletedAt: null },
    });
    if (found !== ids.length) {
      throw new UnprocessableEntityException('One or more role assignees do not exist');
    }
  }

  private async assertOwnedReadyMedia(userId: string, mediaId: string, kind: string) {
    const media = await this.prisma.mediaAsset.findUnique({ where: { id: mediaId } });
    if (!media || media.ownerUserId !== userId) {
      throw new BadRequestException('Media asset not found or not owned by you');
    }
    if (media.status !== 'ready') throw new BadRequestException('Media asset is not ready');
    if (media.kind !== kind) throw new BadRequestException(`Media asset must be of kind ${kind}`);
  }

  private encodeMemberCursor(joinedAt: Date, userId: string): string {
    return Buffer.from(`${joinedAt.toISOString()}|${userId}`).toString('base64');
  }

  private decodeMemberCursor(cursor?: string): { joinedAt: Date; userId: string } | null {
    if (!cursor) return null;
    try {
      const [ts, userId] = Buffer.from(cursor, 'base64').toString('utf8').split('|');
      return { joinedAt: new Date(ts), userId };
    } catch {
      throw new BadRequestException('Invalid cursor');
    }
  }
}
