import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, PostType } from '@prisma/client';
import { PrismaService } from '../../infra/db/prisma.service';
import { EventDispatcher } from '../../infra/queue/event-dispatcher.service';
import { StorageService } from '../../infra/storage/storage.service';
import { createDomainEvent } from '../../infra/events/event-factory';
import { generateId } from '../../infra/db/id.helper';
import { parseMentions } from '../../domain/content/mention.util';
import { postVisibilityPredicate } from '../../domain/content/visibility';
import { buildWorkMeta, loadWorkMetaParts } from '../../domain/work-card/work-card.helper';

/** Published works may be edited only within this window of creation (arch §10.3). */
export const EDIT_WINDOW_MS = 4 * 60 * 60 * 1000;

const AUTHOR_SELECT = {
  id: true,
  username: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
  headline: true,
  isVerified: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class ContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly storage: StorageService,
  ) {}

  // ---- Create -------------------------------------------------------------

  /**
   * Stage 8 (WS5.4) — share-job card projection:
   * post_type='job', no content text, `job_id`/`company_id` set for hydration,
   * visibility per the chosen audience. Emits NO post.published — the job is
   * already announced/indexed via its own events (the projection precedent, §0).
   * Returns the new post id.
   */
  async createJobCard(
    tx: Prisma.TransactionClient,
    authorId: string,
    jobId: string,
    companyId: string,
    visibility: 'everyone',
    communityId?: string | null,
  ): Promise<string> {
    const postId = generateId();
    await tx.post.create({
      data: {
        id: postId,
        authorId,
        postType: 'job',
        contentText: null,
        visibility,
        communityId: communityId ?? null,
        jobId,
        companyId,
        status: 'published',
      },
    });
    return postId;
  }

  /**
   * Stage 8 (WS4.3) — Overview-rail read: published, everyone-visible posts
   * backed by `posts.company_id`. `kind` splits the rail — 'post' = text/media/job
   * cards, 'highlight' = every type. V1 reality:
   * populated only by share-job cards until posting-as-company ships (V2).
   */
  async listCompanyRail(companyId: string, kind: 'highlight' | 'post', limit: number) {
    const typeFilter = kind === 'post' ? { postType: { in: ['job'] as PostType[] } } : {};
    return this.prisma.post.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: 'published',
        visibility: 'everyone',
        ...typeFilter,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        postType: true,
        contentText: true,
        jobId: true,
        companyId: true,
        createdAt: true,
      },
    });
  }

  /** Stage 8 (WS4.3) — paginated view-all for the Overview rails. */
  async listCompanyPostsPaged(
    companyId: string,
    type: 'all' | 'post',
    cursor: string | undefined,
    limit = 20,
  ) {
    const typeFilter = type === 'post' ? { postType: { in: ['job'] as PostType[] } } : {};
    const cursorId = cursor ? cursor : undefined;
    const items = await this.prisma.post.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: 'published',
        visibility: 'everyone',
        ...typeFilter,
      },
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
      cursor: cursorId ? { id: cursorId } : undefined,
      skip: cursorId ? 1 : 0,
      select: { id: true, postType: true, contentText: true, jobId: true, createdAt: true },
    });
    let nextCursor: string | undefined;
    if (items.length > limit) {
      nextCursor = items[limit - 1].id;
      items.length = limit;
    }
    return { items, nextCursor };
  }

  // ---- Edit / delete ------------------------------------------------------

  async deletePost(userId: string, postId: string) {
    const post = await this.prisma.post.findUnique({ where: { id: postId } });
    // Idempotent: deleting an already-gone post is a no-op success.
    if (!post || post.deletedAt) return { success: true };
    if (post.authorId !== userId) {
      throw new ForbiddenException('You can only delete your own posts');
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.post.update({ where: { id: postId }, data: { deletedAt: now } });
      // Soft-cascade child comments (rendered as "comment deleted" client-side).
      await tx.comment.updateMany({
        where: { postId, deletedAt: null },
        data: { deletedAt: now },
      });
    });

    await this.dispatcher.emit(
      createDomainEvent('post.deleted', 'post', postId, userId, { authorId: userId }),
    );
    return { success: true };
  }

  /**
   * Stage 5 (WS7.3) — moderator removal of a reported post. Skips the
   * author-only check (the caller is a community moderator, authorized
   * upstream), but keeps the soft-cascade + `post.deleted` event so counters,
   * search, and feed self-heal exactly as an author delete would.
   */
  async moderatorDeletePost(postId: string, moderatorId: string) {
    const post = await this.prisma.post.findUnique({ where: { id: postId } });
    if (!post || post.deletedAt) return { success: true };
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.post.update({ where: { id: postId }, data: { deletedAt: now } });
      await tx.comment.updateMany({
        where: { postId, deletedAt: null },
        data: { deletedAt: now },
      });
    });
    await this.dispatcher.emit(
      createDomainEvent('post.deleted', 'post', postId, moderatorId, { authorId: post.authorId }),
    );
    return { success: true };
  }

  // ---- Read ---------------------------------------------------------------

  async getPost(viewerId: string, postId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      include: {
        author: { select: AUTHOR_SELECT },
        tags: true,
      },
    });
    if (!post) throw new NotFoundException('Post not found');

    // A non-author may only read a post that passes the shared visibility rules
    // — and that is actually live: a draft, a scheduled post, or a work still
    // waiting on verification belongs to its author alone.
    if (post.authorId !== viewerId) {
      if (post.status !== 'published') throw new NotFoundException('Post not found');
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

    const flags = await this.viewerFlags(viewerId, [postId]);
    const hydrated = this.hydrate(post, flags[postId]) as any;
    // Stage 9: work posts carry their card metadata the same way the feeds do,
    // so a work read through this path (saved list, single post) renders as a
    // work card instead of a title-less husk.
    if (post.postType === 'work') {
      const pf = await this.prisma.portfolio.findUnique({ where: { postId } });
      const parts = await loadWorkMetaParts(this.prisma, viewerId, [postId]);
      const h = hydrated as any;
      h.title = pf?.title ?? null;
      h.summary = pf?.shortDescription ?? null;
      h.workType = pf?.workType ?? null;
      h.coverMediaId = pf?.coverMediaId ?? null;
      h.workMeta = buildWorkMeta(parts[postId], pf?.vouchCount ?? 0, pf?.viewCount ?? 0);
    }
    return hydrated;
  }

  // ---- Shared helpers (reused by portfolio/engagement services) -----------

  /** Resolves `@username` tokens to real users and emits a mention per match. */
  async emitMentions(
    actorId: string,
    text: string | null | undefined,
    entityType: 'post' | 'comment',
    entityId: string,
  ) {
    const usernames = parseMentions(text);
    if (usernames.length === 0) return;
    const users = await this.prisma.user.findMany({
      where: { username: { in: usernames } }, // username is citext → case-insensitive
      select: { id: true },
    });
    for (const u of users) {
      if (u.id === actorId) continue; // never notify yourself
      await this.dispatcher.emit(
        createDomainEvent('mention.created', entityType, entityId, actorId, {
          targetUserId: u.id,
        }),
      );
    }
  }

  /** Per-viewer engagement flags for a batch of posts (never N+1): which the viewer saved. */
  async viewerFlags(
    viewerId: string,
    postIds: string[],
  ): Promise<Record<string, { isSaved: boolean }>> {
    const out: Record<string, { isSaved: boolean }> = {};
    for (const id of postIds) out[id] = { isSaved: false };
    if (postIds.length === 0) return out;

    const saves = await this.prisma.postSave.findMany({
      where: { userId: viewerId, postId: { in: postIds } },
      select: { postId: true },
    });
    for (const s of saves) out[s.postId].isSaved = true;
    return out;
  }

  private hydrate(post: any, flags: { isSaved: boolean }) {
    return {
      id: post.id,
      author: post.author,
      postType: post.postType,
      contentText: post.contentText,
      title: null,
      summary: null,
      visibility: post.visibility,
      communityId: post.communityId,
      location: post.location,
      status: post.status,
      scheduledFor: post.scheduledFor,
      tags: (post.tags ?? []).map((t: any) => t.tag),
      counts: {
        comment: post.commentCount,
        share: post.shareCount,
        save: post.saveCount,
      },
      createdAt: post.createdAt,
      editedAt: post.editedAt,
      ...flags,
    };
  }

  // ---- Validation ---------------------------------------------------------

  /** Asserts a single optional media id is owned by the user and ready. */
  async assertOwnedMedia(userId: string, mediaId: string | null | undefined) {
    if (!mediaId) return;
    const a = await this.prisma.mediaAsset.findUnique({
      where: { id: mediaId },
      select: { ownerUserId: true, status: true },
    });
    if (!a || a.ownerUserId !== userId) {
      throw new ForbiddenException('Media not found or not owned by you');
    }
    if (a.status !== 'ready') {
      throw new UnprocessableEntityException('Media upload is not ready');
    }
  }
}
