import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Stage 8 — Company & Recruiter Panel request/response schemas. One Zod schema
 * per request (platform rule). Option lists are pinned transcriptions of the
 * README Create-Company form (§0). Existing Stage-7 job shapes are extended
 * elsewhere (job.schema.ts), never changed.
 */

export const COMPANY_SIZES = ['only_me', 's1_5', 's5_10', 's10_20', 's20_50', 's50_plus'] as const;
export const COMPANY_TYPES = ['startup', 'smb', 'enterprise', 'education', 'non_profit'] as const;
export const INVESTMENT_STAGES = [
  'seed',
  'series_a',
  'series_b',
  'growth',
  'ipo',
  'acquired',
] as const;
export const SOCIAL_PLATFORMS = ['linkedin', 'x', 'instagram', 'github'] as const;
export const MEMBER_ROLES = ['admin', 'moderator', 'member'] as const;
export const INTERVIEW_MODES = ['online', 'in_person'] as const;
export const INTERVIEW_STATUSES = ['scheduled', 'completed', 'cancelled'] as const;

// Recruiter-settable pipeline targets (can't set back to 'applied').
export const APPLICATION_TARGET_STATUSES = [
  'under_review',
  'shortlisted',
  'interview',
  'offered',
  'rejected',
] as const;

export const MAX_INDUSTRY_TAGS = 10;
export const MAX_LOCATIONS = 10;
export const MAX_BENEFITS = 15;
export const MAX_CULTURE_MEDIA = 10;
export const MAX_SHARE_COMMUNITIES = 5;

const industryTag = z.string().trim().min(1).max(60);
const location = z.string().trim().min(1).max(120);
const benefit = z.string().trim().min(1).max(80);

const socialLink = z.object({
  platform: z.enum(SOCIAL_PLATFORMS),
  url: z.string().trim().url().max(300),
});

/** Shared field group (create + update). All optional; create adds required name. */
const companyFields = {
  logoMediaId: z.string().uuid().optional(),
  bannerMediaId: z.string().uuid().optional(),
  tagline: z.string().trim().max(160).optional(),
  description: z.string().trim().max(100).optional(),
  industryTags: z.array(industryTag).max(MAX_INDUSTRY_TAGS).optional(),
  size: z.enum(COMPANY_SIZES).optional(),
  companyType: z.enum(COMPANY_TYPES).optional(),
  websiteUrl: z.string().trim().url().max(100).optional(),
  investmentStage: z.enum(INVESTMENT_STAGES).optional(),
  locations: z.array(location).max(MAX_LOCATIONS).optional(),
  socialLinks: z
    .array(socialLink)
    .max(SOCIAL_PLATFORMS.length)
    .refine((arr) => new Set(arr.map((a) => a.platform)).size === arr.length, {
      message: 'duplicate_social_platform',
    })
    .optional(),
  benefits: z.array(benefit).max(MAX_BENEFITS).optional(),
  cultureMediaIds: z.array(z.string().uuid()).max(MAX_CULTURE_MEDIA).optional(),
};

// ---- POST /companies ----
export const createCompanySchema = z.object({
  name: z.string().trim().min(1).max(100),
  ...companyFields,
});
export class CreateCompanyDto extends createZodDto(createCompanySchema) {}

// ---- PATCH /companies/:id ---- (full-replace per provided field group)
export const updateCompanySchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    ...companyFields,
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'empty_update' });
export class UpdateCompanyDto extends createZodDto(updateCompanySchema) {}

// ---- Follow ----
// `following` is the state the caller wants; omit it for a plain toggle.
export const followSchema = z.object({ following: z.boolean().optional() });
export class FollowDto extends createZodDto(followSchema) {}

// ---- Report ----
export const reportCompanySchema = z.object({
  reason: z.string().trim().min(1).max(200),
  detail: z.string().trim().max(1000).optional(),
});
export class ReportCompanyDto extends createZodDto(reportCompanySchema) {}

// ---- Members ----
export const addMemberSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(MEMBER_ROLES).default('member'),
  title: z.string().trim().max(80).optional(),
});
export class AddMemberDto extends createZodDto(addMemberSchema) {}

export const updateMemberSchema = z
  .object({
    role: z.enum(MEMBER_ROLES).optional(),
    title: z.string().trim().max(80).nullable().optional(),
  })
  .refine((v) => v.role !== undefined || v.title !== undefined, { message: 'empty_update' });
export class UpdateMemberDto extends createZodDto(updateMemberSchema) {}

// ---- Applicant pipeline ----
export const applicationStatusSchema = z.object({
  to: z.enum(APPLICATION_TARGET_STATUSES),
});
export class ApplicationStatusDto extends createZodDto(applicationStatusSchema) {}

export const applicantListSchema = z.object({
  status: z
    .enum([
      'all',
      'new',
      'applied',
      'under_review',
      'shortlisted',
      'interview',
      'offered',
      'rejected',
    ])
    .default('all'),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export class ApplicantListDto extends createZodDto(applicantListSchema) {}

// ---- Interviews ----
export const scheduleInterviewSchema = z.object({
  scheduledAt: z.string().datetime(),
  durationMinutes: z.number().int().min(1).max(480).default(30),
  mode: z.enum(INTERVIEW_MODES).default('online'),
  locationOrLink: z.string().trim().max(500).optional(),
  assignedTo: z.string().uuid().optional(),
  notes: z.string().trim().max(1000).optional(),
});
export class ScheduleInterviewDto extends createZodDto(scheduleInterviewSchema) {}

export const updateInterviewSchema = z
  .object({
    status: z.enum(['completed', 'cancelled']).optional(),
    scheduledAt: z.string().datetime().optional(),
    durationMinutes: z.number().int().min(1).max(480).optional(),
    mode: z.enum(INTERVIEW_MODES).optional(),
    locationOrLink: z.string().trim().max(500).nullable().optional(),
    assignedTo: z.string().uuid().nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'empty_update' });
export class UpdateInterviewDto extends createZodDto(updateInterviewSchema) {}

export const interviewListSchema = z.object({
  tab: z.enum(['upcoming', 'completed', 'cancelled']).default('upcoming'),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export class InterviewListDto extends createZodDto(interviewListSchema) {}

// ---- Share job ----
export const shareJobSchema = z.object({
  audience: z.enum(['everyone', 'connections']).default('everyone'),
  communityIds: z.array(z.string().uuid()).max(MAX_SHARE_COMMUNITIES).optional(),
});
export class ShareJobDto extends createZodDto(shareJobSchema) {}

// ---- Panel list ----
export const panelListSchema = z.object({
  tab: z.enum(['all', 'active', 'draft', 'closed', 'paused']).default('all'),
  window: z.enum(['7', '30', '90', 'all']).default('all'),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export class PanelListDto extends createZodDto(panelListSchema) {}

// ---- Public list pagination (people, jobs tab) ----
export const listQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export class ListQueryDto extends createZodDto(listQuerySchema) {}
