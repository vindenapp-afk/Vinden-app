import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Stage 3 / WS6 — home feed read surface. Cursor pagination only (never offset).
 * The cursor encodes the last row's (created_at, id) keyset; the service decodes
 * it. Kept as an opaque string here.
 */

export const homeFeedQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().optional(),
});
export class HomeFeedQueryDto extends createZodDto(homeFeedQuerySchema) {}

export const savedPostsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().uuid().optional(),
});
export class SavedPostsQueryDto extends createZodDto(savedPostsQuerySchema) {}
