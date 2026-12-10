import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { withTransaction } from '../../infra/db/transaction.helper';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { generateId } from '../../infra/db/id.helper';
import { MembershipService } from './membership.service';

// Safety caps for lists the v1 API returns whole (no cursor). Far above
// realistic sizes, so responses are unchanged in practice; they stop one
// request from loading an unbounded table. Paginating these is a breaking
// change, proposed in docs/api/API-AUDIT.md (B4).
const MAX_LISTED_INVITES = 200;

type InviteResultStatus =
  'invited' | 'already_member' | 'already_invited' | 'banned' | 'not_messageable' | 'self';

@Injectable()
export class InvitesService {
  private readonly logger = new Logger(InvitesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly membership: MembershipService,
  ) {}

  // ---- Send --------------------------------------------------------------

  async invite(inviterId: string, communityId: string, inviteeIds: string[]) {
    const community = await this.requireCommunity(communityId);
    // Public: any active member may invite. Private: moderator+.
    if (community.visibility === 'private') {
      await this.membership.assertCommunityRole(communityId, inviterId, 'moderator');
    } else {
      await this.membership.assertCommunityRole(communityId, inviterId, 'member');
    }

    const results: { userId: string; status: InviteResultStatus }[] = [];
    for (const inviteeId of [...new Set(inviteeIds)]) {
      results.push(await this.inviteOne(inviterId, community, inviteeId));
    }
    return { results };
  }

  private async inviteOne(
    inviterId: string,
    community: { id: string; name: string },
    inviteeId: string,
  ): Promise<{ userId: string; status: InviteResultStatus }> {
    const communityId = community.id;
    if (inviteeId === inviterId) return { userId: inviteeId, status: 'self' };

    const invitee = await this.prisma.user.findFirst({
      where: { id: inviteeId, deletedAt: null },
      select: { id: true, accountStatus: true },
    });
    if (
      !invitee ||
      invitee.accountStatus === 'pending_deletion' ||
      invitee.accountStatus === 'suspended'
    ) {
      return { userId: inviteeId, status: 'not_messageable' };
    }

    const membership = await this.membership.getMembership(communityId, inviteeId);
    if (membership?.status === 'active') {
      return { userId: inviteeId, status: 'already_member' };
    }
    if (membership?.status === 'banned') {
      return { userId: inviteeId, status: 'banned' };
    }

    // Create the invite row (partial unique catches a concurrent duplicate).
    const inviteId = generateId();
    try {
      await this.prisma.communityInvite.create({
        data: { id: inviteId, communityId, inviterId, inviteeId, status: 'pending' },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return { userId: inviteeId, status: 'already_invited' };
      }
      throw err;
    }

    await this.dispatcher.emit(
      createDomainEvent('community.invite_sent', 'Community', communityId, inviterId, {
        communityId,
        communityName: community.name,
        targetUserId: inviteeId,
        inviteId,
      }),
    );

    return { userId: inviteeId, status: 'invited' };
  }

  // ---- Respond -----------------------------------------------------------

  async listMyInvites(userId: string) {
    const invites = await this.prisma.communityInvite.findMany({
      where: { inviteeId: userId, status: 'pending', community: { deletedAt: null } },
      include: {
        community: { select: { id: true, name: true, description: true, memberCount: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: MAX_LISTED_INVITES,
    });
    return {
      invites: invites.map((i) => ({
        inviteId: i.id,
        inviterId: i.inviterId,
        community: i.community,
      })),
    };
  }

  async accept(userId: string, inviteId: string) {
    const invite = await this.prisma.communityInvite.findUnique({ where: { id: inviteId } });
    if (!invite || invite.inviteeId !== userId) throw new NotFoundException('Invite not found');
    if (invite.status !== 'pending') throw new ConflictException('Invite already responded to');
    const community = await this.requireCommunity(invite.communityId);

    const existing = await this.membership.getMembership(invite.communityId, userId);
    if (existing?.status === 'banned') {
      // Banned in the interim → invalidate the invite.
      await this.prisma.communityInvite.update({
        where: { id: inviteId },
        data: { status: 'declined', respondedAt: new Date() },
      });
      throw new ForbiddenException('You are banned from this community');
    }
    if (existing?.status === 'active') {
      await this.prisma.communityInvite.update({
        where: { id: inviteId },
        data: { status: 'accepted', respondedAt: new Date() },
      });
      return { status: 'already_member' };
    }

    await withTransaction(this.prisma, async (tx) => {
      await tx.communityInvite.update({
        where: { id: inviteId },
        data: { status: 'accepted', respondedAt: new Date() },
      });
      await tx.communityMember.create({
        data: { communityId: invite.communityId, userId, role: 'member', status: 'active' },
      });
      await tx.community.update({
        where: { id: invite.communityId },
        data: { memberCount: { increment: 1 } },
      });
    });

    await this.dispatcher.emit(
      createDomainEvent('community.joined', 'Community', invite.communityId, userId, {
        communityId: invite.communityId,
        communityName: community.name,
      }),
    );
    await this.dispatcher.emit(
      createDomainEvent('community.invite_accepted', 'Community', invite.communityId, userId, {
        communityId: invite.communityId,
        communityName: community.name,
        targetUserId: invite.inviterId,
        inviteId,
      }),
    );
    return { status: 'joined' };
  }

  async decline(userId: string, inviteId: string) {
    const invite = await this.prisma.communityInvite.findUnique({ where: { id: inviteId } });
    if (!invite || invite.inviteeId !== userId) throw new NotFoundException('Invite not found');
    if (invite.status !== 'pending') throw new ConflictException('Invite already responded to');
    await this.prisma.communityInvite.update({
      where: { id: inviteId },
      data: { status: 'declined', respondedAt: new Date() },
    });
    await this.dispatcher.emit(
      createDomainEvent('community.invite_declined', 'Community', invite.communityId, userId, {
        communityId: invite.communityId,
        inviteId,
      }),
    );
    return { status: 'declined' };
  }

  // ---- Admin invites list ------------------------------------------------

  async listCommunityInvites(userId: string, communityId: string) {
    await this.membership.assertCommunityRole(communityId, userId, 'moderator');
    const invites = await this.prisma.communityInvite.findMany({
      where: { communityId, status: 'pending' },
      orderBy: { createdAt: 'desc' },
      take: MAX_LISTED_INVITES,
    });
    return {
      invites: invites.map((i) => ({
        inviteId: i.id,
        inviterId: i.inviterId,
        inviteeId: i.inviteeId,
        createdAt: i.createdAt,
      })),
    };
  }

  async revoke(userId: string, communityId: string, inviteId: string) {
    await this.membership.assertCommunityRole(communityId, userId, 'moderator');
    const invite = await this.prisma.communityInvite.findUnique({ where: { id: inviteId } });
    if (!invite || invite.communityId !== communityId)
      throw new NotFoundException('Invite not found');
    if (invite.status !== 'pending') throw new ConflictException('Invite already responded to');
    await this.prisma.communityInvite.update({
      where: { id: inviteId },
      data: { status: 'declined', respondedAt: new Date() },
    });
    return { ok: true };
  }

  private async requireCommunity(communityId: string) {
    const community = await this.prisma.community.findFirst({
      where: { id: communityId, deletedAt: null },
      select: { id: true, name: true, visibility: true },
    });
    if (!community) throw new NotFoundException('Community not found');
    return community;
  }
}
