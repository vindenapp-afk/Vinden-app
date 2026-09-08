import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { DelayedJobHelper } from '../../lib/queue/delayed-job.helper';
import { createDomainEvent } from '../../lib/domain/events/event-factory';
import { generateId } from '../../lib/db/id.helper';
import { postVisibilityPredicate } from '../../lib/content/visibility';
import { SCHEDULED_POST_PUBLISH_JOB } from '../../lib/queue/job-names';
import { ContentService, EDIT_WINDOW_MS, MAX_SCHEDULE_AHEAD_MS } from './content.service';
import { CreateBlogDto, UpdateBlogDto } from './schemas/blog.schema';

/**
 * Stage 3 / WS4 — blog (article) editor. A blog is a `posts` row
 * (post_type='article') paired 1:1 with a `blogs` row holding the Markdown.
 */
@Injectable()
export class BlogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: EventDispatcher,
    private readonly delayedJobs: DelayedJobHelper,
    private readonly content: ContentService,
  ) {}

  async createBlog(userId: string, dto: CreateBlogDto) {
    await this.content.assertOwnedMedia(userId, dto.coverMediaId);

    let scheduledFor: Date | undefined;
    if (dto.status === 'scheduled') scheduledFor = this.validateScheduledFor(dto.scheduledFor);

    const postId = generateId();
    await this.prisma.$transaction(async (tx) => {
      await tx.post.create({
        data: {
          id: postId,
          authorId: userId,
          postType: 'article',
          visibility: dto.visibility,
          status: dto.status,
          scheduledFor: scheduledFor ?? null,
        },
      });
      await tx.blog.create({
        data: {
          postId,
          title: dto.title,
          description: dto.description ?? null,
          contentMd: dto.contentMd,
          coverMediaId: dto.coverMediaId ?? null,
        },
      });
      if (dto.tags && dto.tags.length > 0) {
        await tx.postTag.createMany({
          data: [...new Set(dto.tags)].map((tag) => ({ postId, tag })),
        });
      }
    });

    if (dto.status === 'published') {
      await this.emitPublished(userId, postId, dto.contentMd);
    } else if (dto.status === 'scheduled' && scheduledFor) {
      await this.delayedJobs.scheduleAt(
        SCHEDULED_POST_PUBLISH_JOB,
        { postId },
        scheduledFor,
        postId,
      );
    }
    return this.getBlog(userId, postId);
  }

  async updateBlog(userId: string, postId: string, dto: UpdateBlogDto) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, postType: 'article', deletedAt: null },
    });
    if (!post) throw new NotFoundException('Blog not found');
    if (post.authorId !== userId) throw new ForbiddenException('You can only edit your own blogs');
    if (Date.now() - post.createdAt.getTime() > EDIT_WINDOW_MS) {
      throw new ForbiddenException('Blogs can only be edited within 4 hours of posting');
    }
    await this.content.assertOwnedMedia(userId, dto.coverMediaId);

    await this.prisma.$transaction(async (tx) => {
      if (dto.visibility) {
        await tx.post.update({
          where: { id: postId },
          data: { visibility: dto.visibility, editedAt: new Date() },
        });
      } else {
        await tx.post.update({ where: { id: postId }, data: { editedAt: new Date() } });
      }
      await tx.blog.update({
        where: { postId },
        data: {
          title: dto.title ?? undefined,
          description: dto.description ?? undefined,
          contentMd: dto.contentMd ?? undefined,
          coverMediaId: dto.coverMediaId ?? undefined,
        },
      });
      if (dto.tags) {
        await tx.postTag.deleteMany({ where: { postId } });
        if (dto.tags.length > 0) {
          await tx.postTag.createMany({
            data: [...new Set(dto.tags)].map((tag) => ({ postId, tag })),
          });
        }
      }
    });

    if (post.status === 'published') {
      await this.dispatcher.emit(
        createDomainEvent('post.updated', 'blog', postId, userId, { authorId: userId }),
      );
    }
    return this.getBlog(userId, postId);
  }

  async getBlog(viewerId: string, postId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, postType: 'article', deletedAt: null },
      include: {
        author: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            avatarUrl: true,
            headline: true,
            isVerified: true,
          },
        },
        blog: true,
        tags: true,
      },
    });
    if (!post || !post.blog) throw new NotFoundException('Blog not found');

    if (post.authorId !== viewerId) {
      const [row] = await this.prisma.$queryRaw<{ ok: boolean }[]>`
        SELECT ${postVisibilityPredicate(
          viewerId,
          Prisma.raw('p.author_id'),
          Prisma.raw('p.visibility'),
          Prisma.raw('p.community_id'),
        )} AS ok
        FROM posts p WHERE p.id = ${postId}::uuid`;
      if (!row?.ok) throw new NotFoundException('Blog not found');
    }

    const flags = await this.content.viewerFlags(viewerId, [postId]);
    return {
      id: post.id,
      author: post.author,
      postType: post.postType,
      visibility: post.visibility,
      status: post.status,
      title: post.blog.title,
      description: post.blog.description,
      contentMd: post.blog.contentMd,
      coverMediaId: post.blog.coverMediaId,
      tags: post.tags.map((t) => t.tag),
      counts: {
        like: post.likeCount,
        comment: post.commentCount,
        repost: post.repostCount,
        share: post.shareCount,
        save: post.saveCount,
      },
      createdAt: post.createdAt,
      editedAt: post.editedAt,
      ...flags[postId],
    };
  }

  private async emitPublished(userId: string, postId: string, contentMd: string) {
    await this.dispatcher.emit(
      createDomainEvent('blog.published', 'blog', postId, userId, { authorId: userId }),
    );
    await this.content.emitMentions(userId, contentMd, 'post', postId);
  }

  private validateScheduledFor(raw: string | undefined): Date {
    if (!raw) throw new BadRequestException('scheduledFor is required for a scheduled blog');
    const when = new Date(raw);
    const delta = when.getTime() - Date.now();
    if (delta <= 0) throw new BadRequestException('scheduledFor must be in the future');
    if (delta > MAX_SCHEDULE_AHEAD_MS) {
      throw new BadRequestException('Blogs can be scheduled at most 24 hours in advance');
    }
    return when;
  }
}
