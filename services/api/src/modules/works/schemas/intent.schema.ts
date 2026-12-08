import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import {
  MAX_WORK_INTENTS,
  MAX_WORK_SKILLS,
  WORK_INTENT_STATUSES,
  WORK_INTENT_TYPES,
  WORK_SKILL_MAX_LEN,
} from '../../../domain/work/work.constants';

/**
 * Post-window work-metadata endpoints (edit-window-EXEMPT — §0). Skills/intents
 * ship in the create form (content module) but are also managed here after the
 * 4h content-edit window so pre-Stage-9 works can be tagged and vouched.
 */

export const workSkillSchema = z.string().trim().toLowerCase().min(1).max(WORK_SKILL_MAX_LEN);

/** PUT /works/:postId/skills — full replace-set (vouch-protected removals, WS4.2). */
export const putWorkSkillsSchema = z.object({
  skills: z.array(workSkillSchema).max(MAX_WORK_SKILLS).default([]),
});
export class PutWorkSkillsDto extends createZodDto(putWorkSkillsSchema) {}

export const workIntentInputSchema = z.object({
  intentType: z.enum(WORK_INTENT_TYPES),
  detail: z.string().trim().max(120).optional(),
});

/** PUT /works/:postId/intents — full replace-set; removal is how "closed" happens. */
export const putWorkIntentsSchema = z.object({
  intents: z
    .array(workIntentInputSchema)
    .max(MAX_WORK_INTENTS)
    .default([])
    .superRefine((arr, ctx) => {
      const seen = new Set<string>();
      arr.forEach((it, i) => {
        if (seen.has(it.intentType)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Duplicate intentType — one intent per type',
            path: [i, 'intentType'],
          });
        }
        seen.add(it.intentType);
      });
    }),
});
export class PutWorkIntentsDto extends createZodDto(putWorkIntentsSchema) {}

/** PATCH /works/:postId/intents/:intentId — open ⇄ filled lifecycle flip. */
export const patchIntentStatusSchema = z.object({
  status: z.enum(WORK_INTENT_STATUSES),
});
export class PatchIntentStatusDto extends createZodDto(patchIntentStatusSchema) {}
