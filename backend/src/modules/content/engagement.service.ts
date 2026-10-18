import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma, ReactionType } from '@prisma/client';
import { postVisibilityPredicate } from '../../lib/content/visibility';
import { PrismaService } from '../../lib/db/prisma.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { generateId } from '../../lib/db/id.helper';
import { DomainException } from '../../common/exceptions/domain.exception';
import { ContentService } from './content.service';
import { fileReport } from '../../lib/reports/report.helper';
import { ReactDto, CreateCommentDto, ReportPostDto, ListCommentsDto } from './schemas/post.schema';

/** Max reply nesting: 3 levels → depths 0,1,2 (arch §10.1). */
const MAX_COMMENT_DEPTH = 2;
const COMMENTS_PAGE = 20;
const SAVED_PAGE = 20;

@Injectable()
export class EngagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly content: ContentService,
  ) {}

  // ---- Reactions ----------------------------------------------------------

  async react(userId: string, postId: string, dto: ReactDto) {
    const post = await this.requirePost(postId, userId);
    // Stage 9 — vouch replaces Like on works only. Every other post type reacts
    // exactly as before (regression-pinned); `unreact` stays allowed so users
    // can clean up pre-existing likes on works.
    if (post.postType === 'work') {
      throw new DomainException('use_vouch_for_works', 'Use a vouch to endorse a work', 422);
    }
    const existing = await this.prisma.reaction.findUnique({
      where: { postId_userId: { postId, userId } },
    });

    if (!existing) {
      const event = createDomainEvent('post.liked', 'post', postId, userId, {
        targetUserId: post.authorId,
        reactionType: dto.reactionType,
        isNewReaction: true,
      });
      try {
        await this.prisma.$transaction(async (tx) => {
          await tx.reaction.create({
            data: {
              id: generateId(),
              postId,
              userId,
              reactionType: dto.reactionType as ReactionType,
            },
          });
          await this.dispatcher.record(tx, event);
        });
      } catch (err) {
        // Concurrent insert — fall through as a type change, no re-count.
        if (!isUniqueViolation(err)) throw err;
        await this.prisma.reaction.update({
          where: { postId_userId: { postId, userId } },
          data: { reactionType: dto.reactionType as ReactionType },
        });
        return { reacted: true, reactionType: dto.reactionType };
      }
      // Genuinely new reaction: increment counter + notify (isNewReaction gates both).
      await this.dispatcher.emit(event);
      return { reacted: true, reactionType: dto.reactionType };
    }

    // Changing the reaction type never re-increments the counter or re-notifies.
    if (existing.reactionType !== dto.reactionType) {
      await this.prisma.reaction.update({
        where: { postId_userId: { postId, userId } },
        data: { reactionType: dto.reactionType as ReactionType },
      });
    }
    return { reacted: true, reactionType: dto.reactionType };
  }

  async unreact(userId: string, postId: string) {
    const event = createDomainEvent('post.unliked', 'post', postId, userId, {});
    const deleted = await this.prisma.$transaction(async (tx) => {
      const result = await tx.reaction.deleteMany({ where: { postId, userId } });
      if (result.count > 0) await this.dispatcher.record(tx, event);
      return result;
    });
    if (deleted.count > 0) await this.dispatcher.emit(event);
    return { reacted: false };
  }

  // ---- Comments -----------------------------------------------------------

  async addComment(userId: string, postId: string, dto: CreateCommentDto) {
    const post = await this.requirePost(postId, userId);

    let depth = 0;
    let recipientId = post.authorId;
    if (dto.parentCommentId) {
      const parent = await this.prisma.comment.findFirst({
        where: { id: dto.parentCommentId, postId, deletedAt: null },
      });
      if (!parent) throw new NotFoundException('Parent comment not found');
      if (parent.depth >= MAX_COMMENT_DEPTH) {
        throw new BadRequestException('Maximum reply depth reached — reply to the comment instead');
      }
      depth = parent.depth + 1;
      recipientId = parent.authorId;
    }

    const commentId = generateId();
    const event = createDomainEvent('comment.added', 'post', postId, userId, {
      targetUserId: recipientId,
      commentId,
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.comment.create({
        data: {
          id: commentId,
          postId,
          authorId: userId,
          parentCommentId: dto.parentCommentId ?? null,
          contentText: dto.contentText,
          depth,
        },
      });
      await this.dispatcher.record(tx, event);
    });

    await this.dispatcher.emit(event);
    await this.content.emitMentions(userId, dto.contentText, 'comment', commentId);

    return this.presentComment(commentId, userId);
  }

  async listComments(userId: string, postId: string, query: ListCommentsDto) {
    await this.requirePost(postId, userId);
    const comments = await this.prisma.comment.findMany({
      where: {
        postId,
        parentCommentId: query.parentCommentId ?? null,
      },
      include: { author: { select: COMMENT_AUTHOR_SELECT } },
      orderBy: { createdAt: 'asc' },
      take: COMMENTS_PAGE + 1,
      cursor: query.cursor ? { id: query.cursor } : undefined,
      skip: query.cursor ? 1 : 0,
    });

    let nextCursor: string | undefined;
    // The cursor is the last row returned: the next page skips the cursor row
    // itself (skip: 1), so the popped extra row as cursor lost one per page.
    if (comments.length > COMMENTS_PAGE) {
      comments.pop();
      nextCursor = comments[comments.length - 1].id;
    }

    const likedIds = await this.likedCommentIds(
      userId,
      comments.map((c) => c.id),
    );
    return {
      comments: comments.map((c) => this.mapComment(c, likedIds.has(c.id))),
      nextCursor,
    };
  }

  async deleteComment(userId: string, commentId: string) {
    const comment = await this.prisma.comment.findUnique({ where: { id: commentId } });
    if (!comment || comment.deletedAt) return { success: true };
    if (comment.authorId !== userId) {
      throw new ForbiddenException('You can only delete your own comments');
    }
    await this.prisma.comment.update({
      where: { id: commentId },
      data: { deletedAt: new Date() },
    });
    await this.dispatcher.emit(
      createDomainEvent('comment.deleted', 'post', comment.postId, userId, { commentId }),
    );
    return { success: true };
  }

  /**
   * Stage 5 (WS7.3) — moderator removal of a reported comment. Skips the
   * author-only check; keeps the `comment.deleted` event so the counter worker
   * decrements the post's comment count.
   */
  async moderatorDeleteComment(commentId: string, moderatorId: string) {
    const comment = await this.prisma.comment.findUnique({ where: { id: commentId } });
    if (!comment || comment.deletedAt) return { success: true };
    await this.prisma.comment.update({
      where: { id: commentId },
      data: { deletedAt: new Date() },
    });
    await this.dispatcher.emit(
      createDomainEvent('comment.deleted', 'post', comment.postId, moderatorId, { commentId }),
    );
    return { success: true };
  }

  async likeComment(userId: string, commentId: string) {
    const comment = await this.prisma.comment.findFirst({
      where: { id: commentId, deletedAt: null },
    });
    if (!comment) throw new NotFoundException('Comment not found');
    await this.requirePost(comment.postId, userId);
    try {
      await this.prisma.commentReaction.create({ data: { commentId, userId } });
    } catch (err) {
      if (isUniqueViolation(err)) return { liked: true }; // already liked, no-op
      throw err;
    }
    await this.dispatcher.emit(
      createDomainEvent('comment.liked', 'comment', commentId, userId, {
        targetUserId: comment.authorId,
      }),
    );
    return { liked: true };
  }

  async unlikeComment(userId: string, commentId: string) {
    const deleted = await this.prisma.commentReaction.deleteMany({
      where: { commentId, userId },
    });
    if (deleted.count > 0) {
      await this.dispatcher.emit(
        createDomainEvent('comment.unliked', 'comment', commentId, userId, {}),
      );
    }
    return { liked: false };
  }

  // ---- Repost / save / share ---------------------------------------------

  async toggleRepost(userId: string, postId: string) {
    const post = await this.requirePost(postId, userId);
    const existing = await this.prisma.repost.findUnique({
      where: { postId_userId: { postId, userId } },
    });
    if (existing) {
      await this.prisma.repost.delete({ where: { postId_userId: { postId, userId } } });
      await this.dispatcher.emit(createDomainEvent('post.unreposted', 'post', postId, userId, {}));
      return { reposted: false };
    }
    await this.prisma.repost.create({ data: { postId, userId } });
    await this.dispatcher.emit(
      createDomainEvent('post.reposted', 'post', postId, userId, { targetUserId: post.authorId }),
    );
    return { reposted: true };
  }

  async toggleSave(userId: string, postId: string) {
    await this.requirePost(postId, userId);
    const existing = await this.prisma.postSave.findUnique({
      where: { postId_userId: { postId, userId } },
    });
    if (existing) {
      await this.prisma.postSave.delete({ where: { postId_userId: { postId, userId } } });
      await this.dispatcher.emit(createDomainEvent('post.unsaved', 'post', postId, userId, {}));
      return { saved: false };
    }
    await this.prisma.postSave.create({ data: { postId, userId } });
    await this.dispatcher.emit(createDomainEvent('post.saved', 'post', postId, userId, {}));
    return { saved: true };
  }

  async listSaved(userId: string, cursor?: string) {
    const saves = await this.prisma.postSave.findMany({
      where: { userId, post: { deletedAt: null } },
      orderBy: { createdAt: 'desc' },
      take: SAVED_PAGE + 1,
      cursor: cursor ? { postId_userId: { postId: cursor, userId } } : undefined,
      skip: cursor ? 1 : 0,
      select: { postId: true },
    });
    let nextCursor: string | undefined;
    // Last returned row as cursor (the next page skips it); see listComments.
    if (saves.length > SAVED_PAGE) {
      saves.pop();
      nextCursor = saves[saves.length - 1].postId;
    }

    const posts = await Promise.all(
      saves.map((s) => this.content.getPost(userId, s.postId).catch(() => null)),
    );
    return { posts: posts.filter((p) => p !== null), nextCursor };
  }

  async share(userId: string, postId: string) {
    await this.requirePost(postId, userId);
    await this.dispatcher.emit(createDomainEvent('post.shared', 'post', postId, userId, {}));
    return { url: `/posts/${postId}` };
  }

  // ---- Report / mute ------------------------------------------------------

  async report(userId: string, postId: string, dto: ReportPostDto) {
    const post = await this.requirePost(postId, userId);
    const ownPost = post.authorId === userId;
    // Stage 5 (WS7.1): via the shared reports lib, stamping community_id so the
    // moderator panel can scope by community.
    const { created } = await fileReport(this.prisma, {
      reporterId: userId,
      entityType: 'post',
      entityId: postId,
      communityId: post.communityId ?? null,
      reason: dto.reason,
      detail: dto.detail,
    });
    if (created) {
      await this.dispatcher.emit(
        createDomainEvent('post.reported', 'post', postId, userId, { reason: dto.reason }),
      );
    }
    return {
      success: true,
      warning: ownPost ? 'You are reporting your own post' : undefined,
    };
  }

  /**
   * Stage 5 (WS7.2): report a comment. Stamps community_id via the comment's
   * parent post so it surfaces in that community's moderator panel.
   */
  async reportComment(userId: string, commentId: string, dto: ReportPostDto) {
    const comment = await this.prisma.comment.findFirst({
      where: { id: commentId, deletedAt: null },
      include: { post: { select: { communityId: true } } },
    });
    if (!comment) throw new NotFoundException('Comment not found');
    await this.requirePost(comment.postId, userId);
    const { created } = await fileReport(this.prisma, {
      reporterId: userId,
      entityType: 'comment',
      entityId: commentId,
      communityId: comment.post?.communityId ?? null,
      reason: dto.reason,
      detail: dto.detail,
    });
    if (created) {
      await this.dispatcher.emit(
        createDomainEvent('comment.reported', 'comment', commentId, userId, { reason: dto.reason }),
      );
    }
    return { success: true };
  }

  async muteAuthor(userId: string, postId: string) {
    const post = await this.requirePost(postId, userId);
    if (post.authorId === userId) {
      throw new BadRequestException('You cannot mute yourself');
    }
    await this.prisma.postAuthorMute.upsert({
      where: {
        muterId_mutedAuthorId: { muterId: userId, mutedAuthorId: post.authorId },
      },
      create: { muterId: userId, mutedAuthorId: post.authorId },
      update: {},
    });
    return { success: true, mutedAuthorId: post.authorId };
  }

  async unmuteAuthor(userId: string, authorId: string) {
    await this.prisma.postAuthorMute.deleteMany({
      where: { muterId: userId, mutedAuthorId: authorId },
    });
    return { success: true };
  }

  // ---- Helpers ------------------------------------------------------------

  private async requirePost(postId: string, viewerId?: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      select: { id: true, authorId: true, status: true, communityId: true, postType: true },
    });
    if (!post) throw new NotFoundException('Post not found');
    // Engagement follows visibility: nobody but the author may react to, comment
    // on, save or repost a post that is not live — including a work still
    // waiting on verification (Vinden V1).
    if (post.status !== 'published' && viewerId !== undefined && post.authorId !== viewerId) {
      throw new NotFoundException('Post not found');
    }
    // ...and follows the same visibility rules as reading it (connections-only,
    // community membership, blocks). Without this a viewer who is denied the
    // read could still react to / comment on / save / repost it by id.
    if (viewerId !== undefined && post.authorId !== viewerId) {
      const [visible] = await this.prisma.$queryRaw<{ ok: boolean }[]>`
        SELECT ${postVisibilityPredicate(
          viewerId,
          Prisma.raw('p.author_id'),
          Prisma.raw('p.visibility'),
          Prisma.raw('p.community_id'),
        )} AS ok
        FROM posts p WHERE p.id = ${postId}::uuid`;
      if (!visible?.ok) throw new NotFoundException('Post not found');
    }
    return post;
  }

  private async likedCommentIds(userId: string, commentIds: string[]): Promise<Set<string>> {
    if (commentIds.length === 0) return new Set();
    const rows = await this.prisma.commentReaction.findMany({
      where: { userId, commentId: { in: commentIds } },
      select: { commentId: true },
    });
    return new Set(rows.map((r) => r.commentId));
  }

  private async presentComment(commentId: string, viewerId: string) {
    const c = await this.prisma.comment.findUniqueOrThrow({
      where: { id: commentId },
      include: { author: { select: COMMENT_AUTHOR_SELECT } },
    });
    const liked = await this.likedCommentIds(viewerId, [commentId]);
    return this.mapComment(c, liked.has(commentId));
  }

  private mapComment(c: any, likedByViewer: boolean) {
    return {
      id: c.id,
      postId: c.postId,
      parentCommentId: c.parentCommentId,
      author: c.author,
      contentText: c.deletedAt ? null : c.contentText,
      isDeleted: !!c.deletedAt,
      depth: c.depth,
      likeCount: c.likeCount,
      likedByViewer,
      createdAt: c.createdAt,
    };
  }
}

const COMMENT_AUTHOR_SELECT = {
  id: true,
  username: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
  isVerified: true,
} satisfies Prisma.UserSelect;

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}
