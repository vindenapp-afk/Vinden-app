import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { WORK_SKILL_MAX_LEN } from '../../../domain/work/work.constants';

/** POST /works/:postId/vouches — validate a specific skill a work demonstrates. */
export const createVouchSchema = z.object({
  skill: z.string().trim().toLowerCase().min(1).max(WORK_SKILL_MAX_LEN),
  note: z.string().trim().max(140).optional(),
});
export class CreateVouchDto extends createZodDto(createVouchSchema) {}

/** GET /works/:postId/vouches — keyset-paginated public voucher list. */
export const listVouchesSchema = z.object({
  skill: z.string().trim().toLowerCase().min(1).max(WORK_SKILL_MAX_LEN).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export class ListVouchesDto extends createZodDto(listVouchesSchema) {}
