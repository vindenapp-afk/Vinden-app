import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Engagement request schemas (comments, reports). Works have their own
 * editor (portfolio.schema.ts); text and media posts no longer exist.
 */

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
