import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Stage 3 / WS4 — blog (article) editor. Content is a Markdown string stored
 * verbatim (blogs.content_md); rendering + preview are client-side. No block JSON.
 */

const tag = z.string().trim().min(1).max(50);

export const createBlogSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(300).optional(),
  contentMd: z.string().min(1),
  coverMediaId: z.string().uuid().optional(),
  visibility: z.enum(['everyone', 'connections']).default('everyone'),
  tags: z.array(tag).max(10).optional(),
  status: z.enum(['published', 'draft', 'scheduled']).default('published'),
  scheduledFor: z.string().datetime().optional(),
});
export class CreateBlogDto extends createZodDto(createBlogSchema) {}

export const updateBlogSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(300).optional(),
  contentMd: z.string().min(1).optional(),
  coverMediaId: z.string().uuid().optional(),
  visibility: z.enum(['everyone', 'connections']).optional(),
  tags: z.array(tag).max(10).optional(),
});
export class UpdateBlogDto extends createZodDto(updateBlogSchema) {}
