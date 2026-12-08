import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import {
  MAX_WORK_INTENTS,
  MAX_WORK_SKILLS,
  WORK_INTENT_TYPES,
  WORK_SKILL_MAX_LEN,
} from '../../../domain/work/work.constants';
import {
  isDribbbleProfileUrl,
  isDribbbleShotUrl,
  isMediumUrl,
} from '../../../domain/verification/source';

// Stage 9 — authored work metadata (ships in the create/update form). Skills are
// free-text (lowercased, ≤60, ≤10/work); intents are ≤7, one per type.
export const workSkillsField = z
  .array(z.string().trim().toLowerCase().min(1).max(WORK_SKILL_MAX_LEN))
  .max(MAX_WORK_SKILLS)
  .default([]);

export const workIntentsField = z
  .array(
    z.object({
      intentType: z.enum(WORK_INTENT_TYPES),
      detail: z.string().trim().max(120).optional(),
    }),
  )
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
  });

/**
 * Stage 3 / WS4 — portfolio (work) block-based editor. On save the service does
 * an atomic clear-and-batch-insert of `blocks` by ordinal (last full save wins),
 * so the client always submits the complete ordered block set.
 */

const url = z.string().url();

export const portfolioBlockSchema = z.object({
  ordinal: z.number().int().nonnegative(),
  blockType: z.enum([
    'heading',
    'paragraph',
    'list',
    'divider',
    'tags',
    'link',
    'mention',
    'button',
    'image',
    'code',
    'file',
    'embed',
  ]),
  contentText: z.string().optional(),
  mediaId: z.string().uuid().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

const newProjectSchema = z.object({
  title: z.string().trim().min(1).max(120),
  logoMediaId: z.string().uuid().optional(),
  category: z.enum(['open_source', 'academic', 'company', 'startup', 'other']),
});

export const createPortfolioSchema = z
  .object({
    title: z.string().trim().min(1).max(50),
    shortDescription: z.string().max(100).optional(),
    workType: z.enum(['case_study', 'research', 'code', 'marketing', 'other']),
    startDate: z.string().date().optional(),
    endDate: z.string().date().optional(),
    isCurrent: z.boolean().default(false),
    selfProject: z.boolean().default(false),
    visibility: z.enum(['everyone', 'only_me']).default('everyone'),
    coverMediaId: z.string().uuid().optional(),
    projectId: z.string().uuid().optional(), // link existing project…
    newProject: newProjectSchema.optional(), // …or create one (mutually exclusive)
    // GitHub project: the id of a repository the user granted to the Vinden
    // GitHub App. The server resolves the repo URL and locks the commit SHA at
    // publish (one-time submission); clients never send the URL or the SHA.
    githubRepoId: z
      .string()
      .regex(/^\d{1,20}$/)
      .optional(),
    figmaUrl: url.optional(),
    youtubeUrl: url.optional(),
    docsUrl: url.optional(), // Google Docs/Slides link (vinden gdrive verification)
    // Medium article link (vinden medium verification). Validated to a
    // medium.com ARTICLE — a profile or custom-domain URL would sail through
    // `url` and then fail deep in the pipeline as `invalid_medium_url`.
    mediumUrl: url
      .refine(isMediumUrl, {
        message:
          'Must be a Medium article URL, e.g. https://medium.com/@you/your-post or https://you.medium.com/your-post',
      })
      .optional(),
    // Dribbble shot + the profile that owns it (vinden dribbble verification).
    // Both are needed: Dribbble WAF-blocks shot pages, so the profile's shot
    // grid is the only readable proof the shot is the author's.
    dribbbleUrl: url
      .refine(isDribbbleShotUrl, {
        message: 'Must be a Dribbble shot URL, e.g. https://dribbble.com/shots/1234567-My-Design',
      })
      .optional(),
    dribbbleProfileUrl: url
      .refine(isDribbbleProfileUrl, {
        message: 'Must be a Dribbble profile URL, e.g. https://dribbble.com/yourhandle',
      })
      .optional(),
    blocks: z.array(portfolioBlockSchema).default([]),
    contributorUserIds: z.array(z.string().uuid()).max(50).optional(),
    status: z.enum(['published', 'draft']).default('published'),
    skills: workSkillsField, // Stage 9
    intents: workIntentsField, // Stage 9
  })
  .superRefine((val, ctx) => {
    if (val.projectId && val.newProject) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide either projectId or newProject, not both',
        path: ['projectId'],
      });
    }
    // A shot link alone cannot be verified — Dribbble blocks shot pages, so
    // without the owning profile there is nothing readable and nothing tying
    // the shot to the author. Say so here rather than failing downstream.
    if (val.dribbbleUrl && !val.dribbbleProfileUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Add your Dribbble profile URL too — it is what proves the shot is yours',
        path: ['dribbbleProfileUrl'],
      });
    }
    if (val.startDate && val.endDate && val.endDate <= val.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'endDate must be after startDate',
        path: ['endDate'],
      });
    }
  });
export class CreatePortfolioDto extends createZodDto(createPortfolioSchema) {}

// Update reuses the same shape (PATCH replaces the full block set atomically).
export const updatePortfolioSchema = createPortfolioSchema;
export class UpdatePortfolioDto extends createZodDto(updatePortfolioSchema) {}
