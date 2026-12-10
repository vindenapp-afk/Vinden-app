import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { WORK_LINK_TYPES, WORK_VIEW_SOURCES } from '../../../domain/work/work.constants';

/** POST /works/:postId/view — client fires once on card-leave with dwell included (§0). */
export const recordViewSchema = z.object({
  source: z.enum(WORK_VIEW_SOURCES),
  dwellSeconds: z.number().int().min(0).max(86_400).optional(),
  communityId: z.string().uuid().optional(),
});
export class RecordViewDto extends createZodDto(recordViewSchema) {}

/** POST /works/:postId/link-click — outbound link click (no dedupe; repeats are meaningful). */
export const recordLinkClickSchema = z.object({
  linkType: z.enum(WORK_LINK_TYPES),
});
export class RecordLinkClickDto extends createZodDto(recordLinkClickSchema) {}
