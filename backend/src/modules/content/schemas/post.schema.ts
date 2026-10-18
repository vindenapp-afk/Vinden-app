import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Stage 3 / WS3 — post create/edit/engagement request schemas.
 *
 * Only `text` and `media` posts are created through this endpoint; articles and
 * portfolios have their own editors (blog.schema.ts / portfolio.schema.ts).
 * Temporal bounds on `scheduledFor` (future, ≤24h out) are enforced in the
 * service where "now" is well-defined — the schema only validates shape.
 */

export const MAX_POST_CONTENT = 10_000;
export const MAX_POST_TAGS = 10;
export const MAX_POST_MEDIA = 10;

const tag = z.string().trim().min(1).max(50);
const publicationUrl = z.string().url().max(2048).refine((value) => {
  const url = new URL(value);
  return url.protocol === 'https:' && !url.username && !url.password;
}, 'Use an HTTPS link without embedded credentials');

export const publicationSchema = z.object({
  kind: z.enum(['podcast', 'product']),
  title: z.string().trim().min(1).max(200),
  url: publicationUrl,
  subtitle: z.string().trim().max(300).optional(),
  durationMinutes: z.number().int().min(1).max(1440).optional(),
}).strict();

export const createPostSchema = z
  .object({
    postType: z.enum(['text', 'media', 'podcast', 'product']),
    publication: publicationSchema.optional(),
    contentText: z.string().max(MAX_POST_CONTENT).optional(),
    visibility: z.enum(['everyone', 'connections']).default('everyone'),
    communityId: z.string().uuid().optional(),
    location: z.string().max(120).optional(),
    tags: z.array(tag).max(MAX_POST_TAGS).optional(),
    mediaIds: z.array(z.string().uuid()).max(MAX_POST_MEDIA).optional(),
    status: z.enum(['published', 'draft', 'scheduled']).default('published'),
    scheduledFor: z.string().datetime().optional(),
  })
  .superRefine((val, ctx) => {
    const hasText = !!val.contentText && val.contentText.trim().length > 0;
    const hasMedia = !!val.mediaIds && val.mediaIds.length > 0;

    // A published post must carry text or media (empty-publish edge case).
    if (val.status === 'published' && !hasText && !hasMedia && !val.publication) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A post must contain text or at least one image',
        path: ['contentText'],
      });
    }
    const isPublication = val.postType === 'podcast' || val.postType === 'product';
    if (isPublication !== !!val.publication || (val.publication && val.publication.kind !== val.postType)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Publication details must match the post type', path: ['publication'] });
    }
    if (val.postType === 'product' && val.publication?.durationMinutes) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Duration applies only to podcasts', path: ['publication', 'durationMinutes'] });
    }
    // media posts must include media; text posts must not.
    if (val.postType === 'media' && !hasMedia) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A media post requires at least one image',
        path: ['mediaIds'],
      });
    }
    if (val.status === 'scheduled' && !val.scheduledFor) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'scheduledFor is required for a scheduled post',
        path: ['scheduledFor'],
      });
    }
  });
export class CreatePostDto extends createZodDto(createPostSchema) {}

export const updatePostSchema = z.object({
  contentText: z.string().max(MAX_POST_CONTENT).optional(),
  visibility: z.enum(['everyone', 'connections']).optional(),
  location: z.string().max(120).optional(),
  tags: z.array(tag).max(MAX_POST_TAGS).optional(),
});
export class UpdatePostDto extends createZodDto(updatePostSchema) {}

export const reactSchema = z.object({
  reactionType: z.enum(['like', 'celebrate', 'support', 'love', 'insightful', 'funny']),
});
export class ReactDto extends createZodDto(reactSchema) {}

export const createCommentSchema = z.object({
  contentText: z.string().trim().min(1).max(1000),
  parentCommentId: z.string().uuid().optional(),
});
export class CreateCommentDto extends createZodDto(createCommentSchema) {}

export const reportPostSchema = z.object({
  reason: z.string().min(1).max(200),
  detail: z.string().max(1000).optional(),
});
export class ReportPostDto extends createZodDto(reportPostSchema) {}

export const listCommentsSchema = z.object({
  parentCommentId: z.string().uuid().optional(),
  cursor: z.string().uuid().optional(),
});
export class ListCommentsDto extends createZodDto(listCommentsSchema) {}
