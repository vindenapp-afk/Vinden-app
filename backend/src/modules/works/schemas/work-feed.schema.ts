import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/** GET /works/feed?scope=&sort=&cursor=&limit= — ranked work feed. */
export const workFeedQuerySchema = z.object({
  scope: z.enum(['discover', 'following', 'communities']).default('discover'),
  sort: z.enum(['recommended', 'newest', 'most_vouched']).default('recommended'),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export class WorkFeedQueryDto extends createZodDto(workFeedQuerySchema) {}
