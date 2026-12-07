import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/** POST /works/:postId/share — share one work into ≤5 communities (per-community results). */
export const shareWorkSchema = z.object({
  communityIds: z.array(z.string().uuid()).min(1).max(5),
});
export class ShareWorkDto extends createZodDto(shareWorkSchema) {}
