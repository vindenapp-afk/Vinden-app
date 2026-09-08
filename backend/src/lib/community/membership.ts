import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CommunityMemberRole } from '@prisma/client';
import { PrismaService } from '../db/prisma.service';

/**
 * Shared community-membership predicate. Kept in `lib/` — not inside a module —
 * so MessagingModule can derive community-chat access without a foreign JOIN
 * into the communities tables (Stage 4 boundary rule; mirrors the
 * `lib/content/visibility.ts` shared-lib pattern). Community chats derive
 * participants from `community_members` at check time, so leaving/banning
 * (Stage 5) revokes chat access instantly with zero messaging-side work.
 *
 * Active = a `community_members` row with `status='active'` (banned users fail).
 */
export async function isActiveCommunityMember(
  prisma: PrismaService,
  communityId: string,
  userId: string,
): Promise<boolean> {
  const row = await prisma.communityMember.findUnique({
    where: { communityId_userId: { communityId, userId } },
    select: { status: true },
  });
  return row?.status === 'active';
}

/**
 * Stage 5 (WS6.1) — posting-access gate for community posts. Kept in `lib/` so
 * ContentModule enforces it without importing CommunitiesModule (boundary rule).
 * `everyone` = any active member; `admins` = admin only; `approved` = admin/mod
 * or a member flagged `is_approved_poster`. Non-members never post.
 */
export async function assertCanPostInCommunity(
  prisma: PrismaService,
  communityId: string,
  userId: string,
): Promise<void> {
  const community = await prisma.community.findFirst({
    where: { id: communityId, deletedAt: null },
    select: { postingAccess: true },
  });
  if (!community) throw new NotFoundException('Community not found');

  const member = await prisma.communityMember.findUnique({
    where: { communityId_userId: { communityId, userId } },
    select: { role: true, status: true, isApprovedPoster: true },
  });
  if (!member || member.status !== 'active') {
    throw new ForbiddenException('You must be an active member to post in this community');
  }

  switch (community.postingAccess) {
    case 'everyone':
      return;
    case 'admins':
      if (member.role !== 'admin') {
        throw new ForbiddenException('Only admins can post in this community');
      }
      return;
    case 'approved':
      if (member.role === 'admin' || member.role === 'moderator' || member.isApprovedPoster) {
        return;
      }
      throw new ForbiddenException('Only approved members can post in this community');
    default:
      return;
  }
}

/**
 * Stage 5 (WS6.4) — community chat can be opened/read when the community exists,
 * is live, and discussions are enabled. Membership is checked separately.
 */
export async function communityDiscussionOpenAllowed(
  prisma: PrismaService,
  communityId: string,
): Promise<boolean> {
  const community = await prisma.community.findFirst({
    where: { id: communityId, deletedAt: null },
    select: { discussionsEnabled: true },
  });
  return !!community?.discussionsEnabled;
}

/**
 * Stage 5 (WS6.4) — sending in community chat additionally requires the
 * discussion_access gate: `everyone` (any active member) or `admins`
 * (moderator+ only). Reads stay member-wide when discussions are enabled.
 */
export async function communityDiscussionSendAllowed(
  prisma: PrismaService,
  communityId: string,
  userId: string,
): Promise<boolean> {
  const community = await prisma.community.findFirst({
    where: { id: communityId, deletedAt: null },
    select: { discussionsEnabled: true, discussionAccess: true },
  });
  if (!community?.discussionsEnabled) return false;
  if (community.discussionAccess === 'everyone') return true;
  const member = await prisma.communityMember.findUnique({
    where: { communityId_userId: { communityId, userId } },
    select: { role: true, status: true },
  });
  if (!member || member.status !== 'active') return false;
  return member.role === 'admin' || member.role === 'moderator';
}

/**
 * Stage 6 (WS3.2) — community-event create gate. Kept in `lib/` so EventsModule
 * enforces it without importing CommunitiesModule (which imports the events
 * barrel — importing back would be a cycle). Semantics mirror Stage 5's
 * `discussion_access`: the community must be live with `events_enabled`, the
 * caller must be an active member, and `event_access='everyone'` admits any
 * active member while `'admins'` admits admins-and-moderators (Appendix C.2).
 */
export async function assertCanCreateCommunityEvent(
  prisma: PrismaService,
  communityId: string,
  userId: string,
): Promise<void> {
  const community = await prisma.community.findFirst({
    where: { id: communityId, deletedAt: null },
    select: { eventsEnabled: true, eventAccess: true },
  });
  if (!community) throw new NotFoundException('Community not found');
  if (!community.eventsEnabled) {
    throw new ForbiddenException('Events are disabled in this community');
  }
  const member = await prisma.communityMember.findUnique({
    where: { communityId_userId: { communityId, userId } },
    select: { role: true, status: true },
  });
  if (!member || member.status !== 'active') {
    throw new ForbiddenException('You must be an active member to create an event here');
  }
  if (
    community.eventAccess === 'admins' &&
    member.role !== 'admin' &&
    member.role !== 'moderator'
  ) {
    throw new ForbiddenException('Only admins can create events in this community');
  }
}

/**
 * Stage 6 (WS3.2) — the caller's active role in a community, or null when they
 * are not an active member. Used by the event edit/cancel authorization
 * (creator OR community admin). Same no-module-import rationale as above.
 */
export async function getActiveCommunityRole(
  prisma: PrismaService,
  communityId: string,
  userId: string,
): Promise<CommunityMemberRole | null> {
  const member = await prisma.communityMember.findUnique({
    where: { communityId_userId: { communityId, userId } },
    select: { role: true, status: true },
  });
  if (!member || member.status !== 'active') return null;
  return member.role;
}
