import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, PostType } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { DelayedJobHelper } from '../../lib/queue/delayed-job.helper';
import { StorageService } from '../../lib/storage/storage.service';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { generateId } from '../../lib/db/id.helper';
import { parseMentions } from '../../lib/content/mention.util';
import { postVisibilityPredicate } from '../../lib/content/visibility';
import { assertCanPostInCommunity } from '../../lib/community/membership';
import { SCHEDULED_POST_PUBLISH_JOB } from '../../lib/queue/job-names';
import { mapEventCardEntity } from '../../lib/events/event-card.helper';
import { buildWorkMeta, loadWorkMetaParts } from '../../lib/work-card/work-card.helper';
import { loadViewerConnectionState } from '../../lib/connections/viewer-connection.helper';
import { CreatePostDto, UpdatePostDto } from './schemas/post.schema';

/** Posts may be edited only within this window of creation (arch §10.3). */
export const EDIT_WINDOW_MS = 4 * 60 * 60 * 1000;
/** Scheduled posts must fire no more than this far in the future (arch §10.3). */
export const MAX_SCHEDULE_AHEAD_MS = 24 * 60 * 60 * 1000;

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
    private readonly delayedJobs: DelayedJobHelper,
    private readonly storage: StorageService,
  ) {}

  // ---- Create -------------------------------------------------------------

  async createPost(userId: string, dto: CreatePostDto) {
    await this.validateMediaIds(userId, dto.mediaIds);
    await this.validateCommunityMembership(userId, dto.communityId);

    let scheduledFor: Date | undefined;
    if (dto.status === 'scheduled') {
      scheduledFor = this.validateScheduledFor(dto.scheduledFor);
    }

    const postId = generateId();
    const publishedEvent = createDomainEvent('post.published', 'post', postId, userId, {
      authorId: userId,
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.post.create({
        data: {
          id: postId,
          authorId: userId,
          postType: dto.postType,
          contentText: dto.contentText ?? null,
          ...(dto.publication ? { publication: dto.publication } : {}),
          visibility: dto.visibility,
          communityId: dto.communityId ?? null,
          location: dto.location ?? null,
          status: dto.status,
          scheduledFor: scheduledFor ?? null,
        },
      });
      await this.insertMediaAndTags(tx, postId, dto.mediaIds, dto.tags);
      if (dto.status === 'published') await this.dispatcher.record(tx, publishedEvent);
    });

    if (dto.status === 'published') {
      await this.dispatcher.emit(publishedEvent);
      await this.emitMentions(userId, dto.contentText, 'post', postId);
    } else if (dto.status === 'scheduled' && scheduledFor) {
      await this.delayedJobs.scheduleAt(
        SCHEDULED_POST_PUBLISH_JOB,
        { postId },
        scheduledFor,
        postId,
      );
    }

    return this.getPost(userId, postId);
  }

  /**
   * Stage 6 (WS3.2/3.3) — create the companion feed/community card for a
   * published event. Called INSIDE the events module's publish transaction (the
   * `tx` handle) so event + card commit atomically — no orphan-card window. The
   * card carries no content text and is never authored through `POST /posts`
   * (it's a projection of the event). Emits NO `post.published` — `event.created`
   * alone drives activity/search/analytics (§0). Returns the new post id.
   */
  async createEventCard(
    tx: Prisma.TransactionClient,
    authorId: string,
    communityId?: string | null,
  ): Promise<string> {
    const postId = generateId();
    await tx.post.create({
      data: {
        id: postId,
        authorId,
        postType: 'event',
        contentText: null,
        visibility: 'everyone',
        communityId: communityId ?? null,
        status: 'published',
      },
    });
    return postId;
  }

  /**
   * Stage 8 (WS5.4) — share-job card projection. Twin of createEventCard:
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
    visibility: 'everyone' | 'connections',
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
   * backed by `posts.company_id`. `kind` splits the rail — 'blog' = article
   * posts, 'post' = text/media/job cards, 'highlight' = the union. V1 reality:
   * populated only by share-job cards until posting-as-company ships (V2).
   */
  async listCompanyRail(companyId: string, kind: 'highlight' | 'post' | 'blog', limit: number) {
    const typeFilter =
      kind === 'blog'
        ? { postType: 'article' as const }
        : kind === 'post'
          ? { postType: { in: ['text', 'media', 'job'] as PostType[] } }
          : {};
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
    type: 'all' | 'post' | 'blog',
    cursor: string | undefined,
    limit = 20,
  ) {
    const kind = type === 'all' ? 'highlight' : type;
    const typeFilter =
      kind === 'blog'
        ? { postType: 'article' as const }
        : kind === 'post'
          ? { postType: { in: ['text', 'media', 'job'] as PostType[] } }
          : {};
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

  async updatePost(userId: string, postId: string, dto: UpdatePostDto) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
    });
    if (!post) throw new NotFoundException('Post not found');
    if (post.authorId !== userId) throw new ForbiddenException('You can only edit your own posts');
    if (Date.now() - post.createdAt.getTime() > EDIT_WINDOW_MS) {
      throw new ForbiddenException('Posts can only be edited within 4 hours of posting');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.post.update({
        where: { id: postId },
        data: {
          contentText: dto.contentText ?? post.contentText,
          visibility: dto.visibility ?? post.visibility,
          location: dto.location ?? post.location,
          editedAt: new Date(),
        },
      });
      if (dto.tags) {
        await tx.postTag.deleteMany({ where: { postId } });
        if (dto.tags.length > 0) {
          await tx.postTag.createMany({
            data: dedupe(dto.tags).map((tag) => ({ postId, tag })),
          });
        }
      }
    });

    // Only published posts are indexed; a re-index keeps FTS body current.
    if (post.status === 'published') {
      await this.dispatcher.emit(
        createDomainEvent('post.updated', 'post', postId, userId, { authorId: userId }),
      );
    }
    return this.getPost(userId, postId);
  }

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
        media: { orderBy: { ordinal: 'asc' } },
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

    // Resolve display urls for attached media (post_media carries no FK to
    // media_assets, so the url lives on a separate batched lookup).
    if (post.media.length > 0) {
      const assets = await this.prisma.mediaAsset.findMany({
        where: { id: { in: post.media.map((m) => m.mediaId) } },
        select: { id: true, storageKey: true },
      });
      // Derive from storage_key (see FeedService.mediaUrls): the stored cdn_url
      // is frozen at presign time and goes stale when the origin host changes.
      const urlById = new Map(assets.map((a) => [a.id, this.storage.getCdnUrl(a.storageKey)]));
      for (const m of post.media as Array<{ mediaId: string; cdnUrl?: string | null }>) {
        m.cdnUrl = urlById.get(m.mediaId) ?? null;
      }
    }

    const flags = await this.viewerFlags(viewerId, [postId]);
    const hydrated = this.hydrate(post, flags[postId]) as any;
    // Same card field the feeds carry, so the post-detail header can hide the
    // connect (+) affordance for an author the viewer already has an edge with.
    hydrated.connectionState = await loadViewerConnectionState(
      this.prisma,
      viewerId,
      post.authorId,
    );

    // Stage 6: event cards carry the event block (single read-only lookup via
    // the lib-defined shape — same read-model exception as the feed join).
    if (post.postType === 'event') {
      const ev = await this.prisma.event.findUnique({ where: { postId } });
      (hydrated as any).event = ev ? mapEventCardEntity(ev) : null;
    }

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

  // ---- Shared helpers (reused by blog/portfolio/engagement services) ------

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

  /** Emits `post.published` and resolves mentions. Shared by scheduled promotion. */
  async emitPublished(actorId: string, postId: string, text: string | null | undefined) {
    await this.dispatcher.emit(
      createDomainEvent('post.published', 'post', postId, actorId, { authorId: actorId }),
    );
    await this.emitMentions(actorId, text, 'post', postId);
  }

  /**
   * Promote a scheduled post to published at its fire time (called by the
   * scheduler worker). No-op if it was cancelled, deleted, or already promoted.
   * `createdAt` is reset to the publish moment so the feed's recency cursor
   * orders it as freshly published, not as of when it was drafted.
   */
  async publishScheduledPost(postId: string) {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      include: { blog: true },
    });
    if (!post || post.deletedAt || post.status !== 'scheduled') return;

    const now = new Date();
    // Vinden V1: a scheduled WORK fires into `pending_verification`, not
    // straight to `published` — the gate applies however the publish was
    // triggered. VerificationWorker promotes it (and resets created_at again)
    // when the report passes.
    const isWork = post.postType === 'work';
    await this.prisma.post.update({
      where: { id: postId },
      data: {
        status: isWork ? 'pending_verification' : 'published',
        scheduledFor: null,
        createdAt: now,
      },
    });

    const actorId = post.authorId;
    if (post.postType === 'article') {
      await this.dispatcher.emit(
        createDomainEvent('blog.published', 'blog', postId, actorId, { authorId: actorId }),
      );
      await this.emitMentions(actorId, post.blog?.contentMd, 'post', postId);
    } else if (isWork) {
      await this.dispatcher.emit(
        createDomainEvent('work.submitted', 'portfolio', postId, actorId, { authorId: actorId }),
      );
    } else {
      await this.emitPublished(actorId, postId, post.contentText);
    }
  }

  /**
   * Per-viewer engagement flags for a batch of posts (never N+1): which the
   * viewer reacted to (and with what), saved, or reposted.
   */
  async viewerFlags(
    viewerId: string,
    postIds: string[],
  ): Promise<Record<string, { myReaction: string | null; isSaved: boolean; isReposted: boolean }>> {
    const out: Record<
      string,
      { myReaction: string | null; isSaved: boolean; isReposted: boolean }
    > = {};
    for (const id of postIds) out[id] = { myReaction: null, isSaved: false, isReposted: false };
    if (postIds.length === 0) return out;

    const [reactions, saves, reposts] = await Promise.all([
      this.prisma.reaction.findMany({
        where: { userId: viewerId, postId: { in: postIds } },
        select: { postId: true, reactionType: true },
      }),
      this.prisma.postSave.findMany({
        where: { userId: viewerId, postId: { in: postIds } },
        select: { postId: true },
      }),
      this.prisma.repost.findMany({
        where: { userId: viewerId, postId: { in: postIds } },
        select: { postId: true },
      }),
    ]);
    for (const r of reactions) out[r.postId].myReaction = r.reactionType;
    for (const s of saves) out[s.postId].isSaved = true;
    for (const r of reposts) out[r.postId].isReposted = true;
    return out;
  }

  private hydrate(
    post: any,
    flags: { myReaction: string | null; isSaved: boolean; isReposted: boolean },
  ) {
    return {
      id: post.id,
      author: post.author,
      postType: post.postType,
      contentText: post.contentText,
      publication: post.publication ?? null,
      title: post.publication?.title ?? null,
      summary: post.publication?.subtitle ?? null,
      visibility: post.visibility,
      communityId: post.communityId,
      location: post.location,
      status: post.status,
      scheduledFor: post.scheduledFor,
      isRepostOf: post.isRepostOf,
      media: (post.media ?? []).map((m: any) => ({
        mediaId: m.mediaId,
        ordinal: m.ordinal,
        url: m.cdnUrl ?? null,
      })),
      tags: (post.tags ?? []).map((t: any) => t.tag),
      counts: {
        like: post.likeCount,
        comment: post.commentCount,
        repost: post.repostCount,
        share: post.shareCount,
        save: post.saveCount,
      },
      createdAt: post.createdAt,
      editedAt: post.editedAt,
      ...flags,
    };
  }

  // ---- Validation ---------------------------------------------------------

  private async validateMediaIds(userId: string, mediaIds: string[] | undefined) {
    if (!mediaIds || mediaIds.length === 0) return;
    if (new Set(mediaIds).size !== mediaIds.length) {
      throw new UnprocessableEntityException('Duplicate media ids');
    }
    const assets = await this.prisma.mediaAsset.findMany({
      where: { id: { in: mediaIds } },
      select: { id: true, ownerUserId: true, kind: true, status: true, contentType: true },
    });
    const byId = new Map(assets.map((a) => [a.id, a]));
    for (const id of mediaIds) {
      const a = byId.get(id);
      if (!a) throw new UnprocessableEntityException(`Media ${id} not found`);
      if (a.ownerUserId !== userId) {
        throw new ForbiddenException('You do not own all referenced media');
      }
      if (a.kind !== 'post_media') {
        throw new UnprocessableEntityException('Media is not a post attachment');
      }
      if (a.status !== 'ready') {
        throw new UnprocessableEntityException('Media upload is not ready');
      }
      // V1: images only; mixed image/video carousels are disallowed.
      if (!a.contentType.startsWith('image/')) {
        throw new UnprocessableEntityException('Only images can be attached to a post in V1');
      }
    }
  }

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

  private async validateCommunityMembership(userId: string, communityId: string | undefined) {
    if (!communityId) return;
    // Stage 5 (WS6.1): posting-access gate (everyone/approved/admins) — a
    // superset of the old active-membership check. Shared lib predicate keeps
    // the module boundary (no import of CommunitiesModule).
    await assertCanPostInCommunity(this.prisma, communityId, userId);
  }

  private validateScheduledFor(raw: string | undefined): Date {
    if (!raw) throw new BadRequestException('scheduledFor is required for a scheduled post');
    const when = new Date(raw);
    const delta = when.getTime() - Date.now();
    if (delta <= 0) throw new BadRequestException('scheduledFor must be in the future');
    if (delta > MAX_SCHEDULE_AHEAD_MS) {
      throw new BadRequestException('Posts can be scheduled at most 24 hours in advance');
    }
    return when;
  }

  private async insertMediaAndTags(
    tx: Prisma.TransactionClient,
    postId: string,
    mediaIds: string[] | undefined,
    tags: string[] | undefined,
  ) {
    if (mediaIds && mediaIds.length > 0) {
      await tx.postMedia.createMany({
        data: mediaIds.map((mediaId, ordinal) => ({ id: generateId(), postId, mediaId, ordinal })),
      });
    }
    if (tags && tags.length > 0) {
      await tx.postTag.createMany({ data: dedupe(tags).map((tag) => ({ postId, tag })) });
    }
  }
}

function dedupe(values: string[]): string[] {
  return [...new Set(values)];
}
