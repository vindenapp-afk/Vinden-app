import {
  Injectable,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, Conversation, ConversationParticipant } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { generateId } from '../../lib/db/id.helper';
import {
  isActiveCommunityMember,
  communityDiscussionOpenAllowed,
  communityDiscussionSendAllowed,
} from '../../lib/community/membership';
import { ConnectionsService } from '../connections';
import { RealtimeEmitter } from '../realtime/realtime-emitter.service';
import {
  CreateGroupInput,
  PatchConversationDto,
  PatchMyParticipantDto,
} from './schemas/conversation.schema';

const GROUP_CAP = 100;
const PIN_CAP = 5;

export interface SendContext {
  conversation: Conversation;
  /** Recipient user ids (everyone with a participant row except the sender). */
  recipientUserIds: string[];
  /** The sender's participant row (lazily ensured for community chats). */
  senderParticipant: ConversationParticipant;
}

@Injectable()
export class MessagingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly emitter: RealtimeEmitter,
    private readonly connections: ConnectionsService,
  ) {}

  // ---- helpers ----------------------------------------------------------

  private directKeyFor(a: string, b: string): string {
    return [a, b].sort().join(':');
  }

  /** Target must exist and be in a messageable lifecycle state. */
  private async assertMessageableUser(userId: string): Promise<void> {
    const u = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { accountStatus: true },
    });
    if (!u || u.accountStatus === 'pending_deletion' || u.accountStatus === 'suspended') {
      throw new NotFoundException('Recipient is unavailable');
    }
  }

  /** Loads the caller's participant row or throws 403. */
  async requireParticipant(
    conversationId: string,
    userId: string,
  ): Promise<ConversationParticipant> {
    const p = await this.prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!p) throw new ForbiddenException('Not a participant in this conversation');
    return p;
  }

  async loadConversation(conversationId: string): Promise<Conversation> {
    const c = await this.prisma.conversation.findFirst({
      where: { id: conversationId, deletedAt: null },
    });
    if (!c) throw new NotFoundException('Conversation not found');
    return c;
  }

  /**
   * Access check for reads/sends: participant row (direct/group) OR active
   * community member (community). Returns the conversation and, when present,
   * the caller's participant row. For community chats a participant row is
   * upserted lazily so per-user prefs/read pointers have a home.
   */
  async resolveAccess(
    conversationId: string,
    userId: string,
    { ensureParticipant = false }: { ensureParticipant?: boolean } = {},
  ): Promise<{ conversation: Conversation; participant: ConversationParticipant | null }> {
    const conversation = await this.loadConversation(conversationId);

    if (conversation.type === 'community') {
      const active = await isActiveCommunityMember(this.prisma, conversation.communityId!, userId);
      if (!active) throw new ForbiddenException('Not an active member of this community');
      let participant = await this.prisma.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId } },
      });
      if (!participant && ensureParticipant) {
        participant = await this.ensureCommunityParticipant(conversationId, userId);
      }
      return { conversation, participant };
    }

    const participant = await this.requireParticipant(conversationId, userId);
    return { conversation, participant };
  }

  private async ensureCommunityParticipant(
    conversationId: string,
    userId: string,
  ): Promise<ConversationParticipant> {
    return this.prisma.conversationParticipant.upsert({
      where: { conversationId_userId: { conversationId, userId } },
      create: { conversationId, userId, role: 'member' },
      update: {},
    });
  }

  // ---- WS4.2: start DM --------------------------------------------------

  async startDirect(userId: string, targetUserId: string) {
    if (userId === targetUserId) {
      throw new ConflictException('Cannot start a conversation with yourself');
    }
    await this.assertMessageableUser(targetUserId);
    if (await this.connections.isBlockedPair(userId, targetUserId)) {
      throw new ForbiddenException('Messaging is blocked between these users');
    }

    const directKey = this.directKeyFor(userId, targetUserId);

    const existing = await this.prisma.conversation.findUnique({ where: { directKey } });
    if (existing) return { conversation: existing, created: false };

    const id = generateId();
    try {
      const conversation = await this.prisma.$transaction(async (tx) => {
        const conv = await tx.conversation.create({
          data: { id, type: 'direct', directKey, createdBy: userId },
        });
        await tx.conversationParticipant.createMany({
          data: [
            { conversationId: id, userId },
            { conversationId: id, userId: targetUserId },
          ],
        });
        return conv;
      });

      await this.dispatcher.emit(
        createDomainEvent('conversation.created', 'Conversation', id, userId, {
          conversationType: 'direct',
          memberIds: [userId, targetUserId],
        }),
      );
      this.emitter.emitToUsers([userId, targetUserId], 'CONVERSATION_NEW', {
        conversationId: id,
        type: 'direct',
      });
      return { conversation, created: true };
    } catch (err) {
      // Concurrent start raced us to the unique direct_key — return the winner.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const winner = await this.prisma.conversation.findUnique({ where: { directKey } });
        if (winner) return { conversation: winner, created: false };
      }
      throw err;
    }
  }

  // ---- WS4.3: create group ---------------------------------------------

  async createGroup(userId: string, data: CreateGroupInput) {
    const memberIds = [...new Set(data.memberIds.filter((m) => m !== userId))];
    // creator + members ≤ 100
    if (memberIds.length + 1 > GROUP_CAP) {
      throw new UnprocessableEntityException(`A group can have at most ${GROUP_CAP} members`);
    }
    for (const m of memberIds) {
      await this.assertMessageableUser(m);
    }
    if (data.avatarMediaId) {
      await this.assertOwnedReadyMedia(userId, data.avatarMediaId, 'chat_image');
    }

    const id = generateId();
    const allMembers = [userId, ...memberIds];
    await this.prisma.$transaction(async (tx) => {
      await tx.conversation.create({
        data: {
          id,
          type: 'group',
          title: data.title,
          avatarMediaId: data.avatarMediaId ?? null,
          createdBy: userId,
        },
      });
      await tx.conversationParticipant.createMany({
        data: allMembers.map((m) => ({
          conversationId: id,
          userId: m,
          role: m === userId ? ('admin' as const) : ('member' as const),
        })),
      });
    });

    await this.dispatcher.emit(
      createDomainEvent('conversation.created', 'Conversation', id, userId, {
        conversationType: 'group',
        memberIds: allMembers,
        title: data.title,
      }),
    );
    this.emitter.emitToUsers(allMembers, 'CONVERSATION_NEW', {
      conversationId: id,
      type: 'group',
      title: data.title,
    });

    return { conversationId: id };
  }

  private async assertOwnedReadyMedia(userId: string, mediaId: string, kind: string) {
    const media = await this.prisma.mediaAsset.findUnique({ where: { id: mediaId } });
    if (!media || media.ownerUserId !== userId) {
      throw new BadRequestException('Media asset not found or not owned by you');
    }
    if (media.status !== 'ready') {
      throw new BadRequestException('Media asset is not ready');
    }
    if (media.kind !== kind) {
      throw new BadRequestException(`Media asset must be of kind ${kind}`);
    }
  }

  // ---- WS4.4: community chat resolution --------------------------------

  async resolveCommunityConversation(userId: string, communityId: string) {
    const community = await this.prisma.community.findFirst({
      where: { id: communityId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!community) throw new NotFoundException('Community not found');

    if (!(await isActiveCommunityMember(this.prisma, communityId, userId))) {
      throw new ForbiddenException('Not an active member of this community');
    }
    // Stage 5 (WS6.4): discussions feature toggle gates chat reachability.
    if (!(await communityDiscussionOpenAllowed(this.prisma, communityId))) {
      throw new ForbiddenException('Discussions are disabled for this community');
    }

    let conversation = await this.prisma.conversation.findUnique({ where: { communityId } });
    if (!conversation) {
      const id = generateId();
      try {
        conversation = await this.prisma.conversation.create({
          data: { id, type: 'community', communityId, title: community.name, createdBy: userId },
        });
        await this.dispatcher.emit(
          createDomainEvent('conversation.created', 'Conversation', id, userId, {
            conversationType: 'community',
            communityId,
            memberIds: [],
          }),
        );
      } catch (err) {
        // UNIQUE community_id makes the create race-safe — re-read the winner.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          conversation = await this.prisma.conversation.findUnique({ where: { communityId } });
        } else {
          throw err;
        }
      }
    }
    if (!conversation) throw new NotFoundException('Conversation not found');

    // Upsert the caller's participant row so prefs/read pointers have a home.
    await this.ensureCommunityParticipant(conversation.id, userId);
    return { conversation };
  }

  // ---- WS4.5: participants & permissions -------------------------------

  async addParticipants(userId: string, conversationId: string, userIds: string[]) {
    const conversation = await this.loadConversation(conversationId);
    if (conversation.type !== 'group') {
      throw new BadRequestException('Participants can only be added to group conversations');
    }
    const me = await this.requireParticipant(conversationId, userId);
    if (conversation.addPermission === 'admins' && me.role !== 'admin') {
      throw new ForbiddenException('Only admins can add participants to this group');
    }

    const toAdd = [...new Set(userIds)];
    for (const m of toAdd) {
      await this.assertMessageableUser(m);
    }

    const added = await this.prisma.$transaction(async (tx) => {
      // Lock the conversation row so concurrent adds can't blow past the cap.
      await tx.$queryRaw`SELECT 1 FROM conversations WHERE id = ${conversationId}::uuid FOR UPDATE`;
      const current = await tx.conversationParticipant.count({ where: { conversationId } });
      const existing = await tx.conversationParticipant.findMany({
        where: { conversationId, userId: { in: toAdd } },
        select: { userId: true },
      });
      const existingIds = new Set(existing.map((e) => e.userId));
      const newOnes = toAdd.filter((m) => !existingIds.has(m));
      if (current + newOnes.length > GROUP_CAP) {
        throw new UnprocessableEntityException(`A group can have at most ${GROUP_CAP} members`);
      }
      if (newOnes.length > 0) {
        await tx.conversationParticipant.createMany({
          data: newOnes.map((m) => ({ conversationId, userId: m, role: 'member' as const })),
        });
      }
      return newOnes;
    });

    for (const m of added) {
      await this.dispatcher.emit(
        createDomainEvent('conversation.member_added', 'Conversation', conversationId, userId, {
          conversationId,
          userId: m,
          title: conversation.title,
        }),
      );
    }
    if (added.length > 0) {
      const members = await this.participantIds(conversationId);
      this.emitter.emitToUsers(members, 'CONVERSATION_UPDATED', {
        conversationId,
        addedUserIds: added,
      });
      this.emitter.emitToUsers(added, 'CONVERSATION_NEW', {
        conversationId,
        type: 'group',
        title: conversation.title,
      });
    }
    return { added };
  }

  async removeParticipant(userId: string, conversationId: string, targetUserId: string) {
    const conversation = await this.loadConversation(conversationId);
    if (conversation.type !== 'group') {
      throw new BadRequestException('Participants can only be removed from group conversations');
    }
    const me = await this.requireParticipant(conversationId, userId);
    const isSelf = userId === targetUserId;
    if (!isSelf && me.role !== 'admin') {
      throw new ForbiddenException('Only admins can remove other participants');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM conversations WHERE id = ${conversationId}::uuid FOR UPDATE`;
      const target = await tx.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId: targetUserId } },
      });
      if (!target) throw new NotFoundException('Participant not found');

      await tx.conversationParticipant.delete({
        where: { conversationId_userId: { conversationId, userId: targetUserId } },
      });

      const remaining = await tx.conversationParticipant.findMany({
        where: { conversationId },
        orderBy: { joinedAt: 'asc' },
      });

      if (remaining.length === 0) {
        // Last participant left → soft-delete the conversation.
        await tx.conversation.update({
          where: { id: conversationId },
          data: { deletedAt: new Date() },
        });
        return;
      }

      // Maintain the ≥1-admin invariant: if no admin remains, promote the
      // longest-tenured member (MVP auto-promote — role transfer UX is Stage 5).
      const hasAdmin = remaining.some((p) => p.role === 'admin');
      if (!hasAdmin) {
        await tx.conversationParticipant.update({
          where: { conversationId_userId: { conversationId, userId: remaining[0].userId } },
          data: { role: 'admin' },
        });
      }
    });

    await this.dispatcher.emit(
      createDomainEvent('conversation.member_removed', 'Conversation', conversationId, userId, {
        conversationId,
        userId: targetUserId,
      }),
    );
    // Membership ended: stop typing fan-out to the removed user's open sockets.
    this.emitter.evictFromConversation(targetUserId, conversationId);
    const members = await this.participantIds(conversationId);
    this.emitter.emitToUsers([...members, targetUserId], 'CONVERSATION_UPDATED', {
      conversationId,
      removedUserId: targetUserId,
    });
    return { removed: targetUserId };
  }

  async patchConversation(userId: string, conversationId: string, data: PatchConversationDto) {
    const conversation = await this.loadConversation(conversationId);
    if (conversation.type === 'direct') {
      throw new BadRequestException('Direct conversations cannot be edited');
    }
    const me = await this.requireParticipant(conversationId, userId);
    if (me.role !== 'admin') {
      throw new ForbiddenException('Only admins can edit this conversation');
    }
    if (data.avatarMediaId) {
      await this.assertOwnedReadyMedia(userId, data.avatarMediaId, 'chat_image');
    }

    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        title: data.title,
        avatarMediaId: data.avatarMediaId,
        sendPermission: data.sendPermission,
        addPermission: data.addPermission,
      },
    });
    const members = await this.participantIds(conversationId);
    this.emitter.emitToUsers(members, 'CONVERSATION_UPDATED', {
      conversationId,
      title: updated.title,
      avatarMediaId: updated.avatarMediaId,
      sendPermission: updated.sendPermission,
      addPermission: updated.addPermission,
    });
    return updated;
  }

  async setParticipantRole(
    userId: string,
    conversationId: string,
    targetUserId: string,
    role: 'member' | 'admin',
  ) {
    const conversation = await this.loadConversation(conversationId);
    if (conversation.type !== 'group') {
      throw new BadRequestException('Roles only apply to group conversations');
    }
    const me = await this.requireParticipant(conversationId, userId);
    if (me.role !== 'admin') throw new ForbiddenException('Only admins can change roles');

    await this.prisma.$transaction(async (tx) => {
      const target = await tx.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId: targetUserId } },
      });
      if (!target) throw new NotFoundException('Participant not found');

      if (role === 'member' && target.role === 'admin') {
        const adminCount = await tx.conversationParticipant.count({
          where: { conversationId, role: 'admin' },
        });
        if (adminCount <= 1) {
          throw new UnprocessableEntityException('Cannot demote the last admin');
        }
      }
      await tx.conversationParticipant.update({
        where: { conversationId_userId: { conversationId, userId: targetUserId } },
        data: { role },
      });
    });
    return { userId: targetUserId, role };
  }

  async patchMyParticipant(userId: string, conversationId: string, data: PatchMyParticipantDto) {
    // Access (participant row, or ensure one for community members).
    const { participant } = await this.resolveAccess(conversationId, userId, {
      ensureParticipant: true,
    });
    if (!participant) throw new ForbiddenException('Not a participant in this conversation');

    if (data.isPinned === true && !participant.isPinned) {
      const pinned = await this.prisma.conversationParticipant.count({
        where: { userId, isPinned: true },
      });
      if (pinned >= PIN_CAP) {
        throw new UnprocessableEntityException(`You can pin at most ${PIN_CAP} conversations`);
      }
    }

    return this.prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: {
        isMuted: data.isMuted,
        isPinned: data.isPinned,
        notifLevel: data.notifLevel,
        showReadReceipts: data.showReadReceipts,
      },
    });
  }

  // ---- shared: send context (used by message-flow) ---------------------

  async participantIds(conversationId: string): Promise<string[]> {
    const rows = await this.prisma.conversationParticipant.findMany({
      where: { conversationId },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  /**
   * Resolves everything sendMessage needs: access + permission + block re-check
   * + recipient list. Community recipients are only users who opened the chat
   * (have a participant row) — users who never opened it get no counter.
   */
  async resolveSendContext(conversationId: string, senderId: string): Promise<SendContext> {
    const { conversation, participant } = await this.resolveAccess(conversationId, senderId, {
      ensureParticipant: true,
    });
    if (!participant) throw new ForbiddenException('Not a participant in this conversation');

    // send_permission='admins' → group: participant admin; community: community admin/moderator.
    if (conversation.sendPermission === 'admins') {
      if (conversation.type === 'group' && participant.role !== 'admin') {
        throw new ForbiddenException('Only admins can send messages in this group');
      }
      if (conversation.type === 'community') {
        const cm = await this.prisma.communityMember.findUnique({
          where: {
            communityId_userId: { communityId: conversation.communityId!, userId: senderId },
          },
          select: { role: true },
        });
        if (!cm || (cm.role !== 'admin' && cm.role !== 'moderator')) {
          throw new ForbiddenException('Only admins can send messages in this community');
        }
      }
    }

    // Stage 5 (WS6.4): community sends additionally require the discussion_access
    // gate (everyone → any active member; admins → moderator+). Reads/history
    // stay member-wide when discussions are enabled.
    if (conversation.type === 'community') {
      if (
        !(await communityDiscussionSendAllowed(this.prisma, conversation.communityId!, senderId))
      ) {
        throw new ForbiddenException('You are not allowed to send messages in this community');
      }
    }

    if (conversation.type === 'direct') {
      const otherId = await this.directPeerId(conversationId, senderId);
      if (otherId && (await this.connections.isBlockedPair(senderId, otherId))) {
        throw new ForbiddenException('Messaging is blocked between these users');
      }
    }

    const recipients = await this.prisma.conversationParticipant.findMany({
      where: { conversationId, userId: { not: senderId } },
      select: { userId: true },
    });

    return {
      conversation,
      recipientUserIds: recipients.map((r) => r.userId),
      senderParticipant: participant,
    };
  }

  async directPeerId(conversationId: string, userId: string): Promise<string | null> {
    const other = await this.prisma.conversationParticipant.findFirst({
      where: { conversationId, userId: { not: userId } },
      select: { userId: true },
    });
    return other?.userId ?? null;
  }
}
