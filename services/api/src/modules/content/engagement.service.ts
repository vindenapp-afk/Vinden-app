import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { postVisibilityPredicate } from '../../domain/content/visibility';
import { PrismaService } from '../../infra/db/prisma.service';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { generateId } from '../../infra/db/id.helper';
import { DomainException } from '../../common/exceptions/domain.exception';
import { ContentService } from './content.service';
import { fileReport } from '../../domain/reports/report.helper';
import { CreateCommentDto, ReportPostDto, ListCommentsDto } from './schemas/post.schema';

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

  // ---- Save / share ---------------------------------------------

  async toggleSave(userId: string, postId: string) {
    await this.requirePost(postId, userId);
    const existing = await this.prisma.postSave.findUnique({
      where: { postId_userId: { postId, userId } },
    });
    // Count-based writes: a double tap that races another request is a no-op
    // (no 500 on the unique key, no duplicate event).
    if (existing) {
      const removed = await this.prisma.postSave.deleteMany({ where: { postId, userId } });
      if (removed.count > 0)
        await this.dispatcher.emit(createDomainEvent('post.unsaved', 'post', postId, userId, {}));
      return { saved: false };
    }
    const added = await this.prisma.postSave.createMany({
      data: [{ postId, userId }],
      skipDuplicates: true,
    });
    if (added.count > 0)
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
      // A saved post that is gone or no longer visible is skipped; any other
      // failure is a real error and surfaces.
      saves.map((s) =>
        this.content.getPost(userId, s.postId).catch((err: unknown) => {
          if (err instanceof NotFoundException) return null;
          throw err;
        }),
      ),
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
    // Engagement follows visibility: nobody but the author may comment on,
    // save or share a post that is not live — including a work still
    // waiting on verification (Vinden V1).
    if (post.status !== 'published' && viewerId !== undefined && post.authorId !== viewerId) {
      throw new NotFoundException('Post not found');
    }
    // ...and follows the same visibility rules as reading it (only-me,
    // community membership, blocks). Without this a viewer who is denied the
    // read could still comment on / save / share it by id.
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
