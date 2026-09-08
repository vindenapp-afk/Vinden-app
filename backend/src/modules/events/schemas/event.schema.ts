import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Stage 6 — Events request schemas. Temporal invariants that need a
 * well-defined "now" (start_at in the future) are re-checked in the service;
 * the schema also refines them so the common case fails fast at the edge.
 * `companyId` is intentionally absent (Stage 8).
 */

export const MAX_EVENT_TAGS = 10;
export const MAX_EVENT_SPEAKERS = 10;
export const MAX_EVENT_GUIDELINES = 10;

export const EVENT_CATEGORIES = [
  'technology',
  'business',
  'design',
  'marketing',
  'career',
  'education',
  'networking',
  'other',
] as const;

export const EVENT_TYPES = ['mega_event', 'cohort', 'ama', 'workshop', 'career', 'other'] as const;

/** IANA zone validation via the Intl API — Node 22, no dependency (§0). */
function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const timezone = z
  .string()
  .min(1)
  .max(64)
  .refine(isValidTimezone, { message: 'Invalid IANA timezone' });

const httpsUrl = z
  .string()
  .url()
  .max(500)
  .refine((u) => u.startsWith('https://'), { message: 'Meeting URL must be https' });

const tag = z.string().trim().min(1).max(40);

const speaker = z.object({
  name: z.string().trim().min(1).max(80),
  company: z.string().trim().max(80).optional(),
  designation: z.string().trim().max(80).optional(),
  intro: z.string().trim().max(100).optional(),
});

const guideline = z.string().trim().min(1).max(100);

const eventBase = {
  title: z.string().trim().min(1).max(120),
  description: z.string().max(1000).optional(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  timezone,
  venue: z.string().trim().max(300).optional(),
  meetingUrl: httpsUrl.optional(),
  language: z.string().trim().max(40).optional(),
  category: z.enum(EVENT_CATEGORIES),
  eventType: z.enum(EVENT_TYPES),
  priceType: z.enum(['free', 'paid']).default('free'),
  capacity: z.number().int().min(1).optional(),
  posterMediaId: z.string().uuid().optional(),
  tags: z.array(tag).max(MAX_EVENT_TAGS).optional(),
  speakers: z.array(speaker).max(MAX_EVENT_SPEAKERS).optional(),
  guidelines: z.array(guideline).max(MAX_EVENT_GUIDELINES).optional(),
};

export const createEventSchema = z
  .object({
    ...eventBase,
    communityId: z.string().uuid().optional(),
    companyId: z.string().uuid().optional(), // Stage 8 — company events (recruiter-gated)
    status: z.enum(['draft', 'published']).default('published'),
  })
  .superRefine((val, ctx) => {
    if (new Date(val.endAt).getTime() <= new Date(val.startAt).getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'endAt must be after startAt',
        path: ['endAt'],
      });
    }
    if (new Date(val.startAt).getTime() <= Date.now()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'startAt must be in the future',
        path: ['startAt'],
      });
    }
    const hasVenue = !!val.venue && val.venue.trim().length > 0;
    const hasUrl = !!val.meetingUrl;
    if (!hasVenue && !hasUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'An event needs a venue or a meeting URL',
        path: ['venue'],
      });
    }
  });
export class CreateEventDto extends createZodDto(createEventSchema) {}

// Edit: everything except communityId + status. All optional; cross-field time
// checks (endAt>startAt, capacity floor) are enforced in the service where the
// existing row is known.
export const updateEventSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().max(1000).nullable().optional(),
    startAt: z.string().datetime().optional(),
    endAt: z.string().datetime().optional(),
    timezone: timezone.optional(),
    venue: z.string().trim().max(300).nullable().optional(),
    meetingUrl: httpsUrl.nullable().optional(),
    language: z.string().trim().max(40).nullable().optional(),
    category: z.enum(EVENT_CATEGORIES).optional(),
    eventType: z.enum(EVENT_TYPES).optional(),
    priceType: z.enum(['free', 'paid']).optional(),
    capacity: z.number().int().min(1).nullable().optional(),
    posterMediaId: z.string().uuid().nullable().optional(),
    companyId: z.string().uuid().nullable().optional(), // Stage 8 — set/clear company (recruiter-gated)
    tags: z.array(tag).max(MAX_EVENT_TAGS).optional(),
    speakers: z.array(speaker).max(MAX_EVENT_SPEAKERS).optional(),
    guidelines: z.array(guideline).max(MAX_EVENT_GUIDELINES).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.startAt && val.endAt) {
      if (new Date(val.endAt).getTime() <= new Date(val.startAt).getTime()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'endAt must be after startAt',
          path: ['endAt'],
        });
      }
    }
  });
export class UpdateEventDto extends createZodDto(updateEventSchema) {}

export const listEventsSchema = z.object({
  scope: z.enum(['discover', 'mine']).default('discover'),
  chip: z.enum(['all', 'live', 'upcoming', 'past', 'saved']).default('all'),
  category: z.enum(EVENT_CATEGORIES).optional(),
  eventType: z.enum(EVENT_TYPES).optional(),
  priceType: z.enum(['free', 'paid']).optional(),
  communityId: z.string().uuid().optional(),
  companyId: z.string().uuid().optional(), // Stage 8 — company events tab / overview view-all
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export class ListEventsDto extends createZodDto(listEventsSchema) {}

export const attendeesQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export class AttendeesQueryDto extends createZodDto(attendeesQuerySchema) {}

export const reportEventSchema = z.object({
  reason: z.string().trim().min(1).max(200),
  detail: z.string().trim().max(1000).optional(),
});
export class ReportEventDto extends createZodDto(reportEventSchema) {}
