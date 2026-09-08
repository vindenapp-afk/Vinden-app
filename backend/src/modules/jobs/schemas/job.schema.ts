import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Stage 7 — Jobs & ATS request/response schemas. One Zod schema per
 * request (platform rule). Salary invariants are refined here (fail-fast at the
 * edge) AND re-checked by DB CHECK constraints (defense in depth).
 */

export const WORK_MODES = ['onsite', 'hybrid', 'remote'] as const;
export const EMPLOYMENT_TYPES = [
  'full_time',
  'part_time',
  'contract',
  'internship',
  'freelance',
  'co_founder',
] as const;
export const SALARY_PERIODS = ['yearly', 'monthly', 'hourly'] as const;
export const JOB_URGENCIES = ['none', 'hiring_urgently'] as const;

// Pinned option lists (spec, Appendix C #7) — stored-only until Stage 8.
export const EXPERIENCE_LEVELS = ['fresher', '1-2', '3-5', '6-10', '15+'] as const;
export const COMPANY_SIZES = [
  '1-10',
  '11-50',
  '51-200',
  '201-500',
  '501-1000',
  '1001-5000',
  '5000+',
] as const;
export const INVESTMENT_STAGES = [
  'seed',
  'series_a',
  'series_b',
  'growth',
  'ipo',
  'acquired',
] as const;

// WS5.3 — the two spec size lists disagree (pref buckets 1-10…5000+ vs company
// buckets Only-me…50+). This fixed table maps a preference bucket to the set of
// company buckets whose ranges overlap, so the lit-up `company_size` filter is
// deterministic rather than filtering on nothing (Appendix C #4). Company
// buckets everything above pref 51-200 collapse onto `s50_plus`.
export const PREF_TO_COMPANY_SIZE: Record<string, string[]> = {
  '1-10': ['only_me', 's1_5', 's5_10'],
  '11-50': ['s10_20', 's20_50'],
  '51-200': ['s50_plus'],
  '201-500': ['s50_plus'],
  '501-1000': ['s50_plus'],
  '1001-5000': ['s50_plus'],
  '5000+': ['s50_plus'],
};

export const MAX_JOB_SKILLS = 20;
export const MAX_JOB_LOCATIONS = 5;
export const MAX_PREF_SKILLS = 20;
export const MAX_PREF_MARKETS = 10;

const skill = z.string().trim().min(1).max(60);
const location = z.string().trim().min(1).max(120);

/**
 * Upper bound for every salary field. `job_preferences.salary_min/max` and
 * `jobs.salary_min/max` are Prisma `Int` = Postgres INT4, so anything past this
 * is not a business-rule rejection but a column overflow: Prisma raises a
 * ConversionError ("Unable to fit integer value ... into an INT4") *during query
 * execution*, which surfaces as a 500 with raw driver internals instead of a
 * 422. Validating here turns that into a normal field error.
 */
const MAX_SALARY = 2_147_483_647;

/** Shared salary refine: negatives and INT4 overflow blocked, min ≤ max when both present. */
function refineSalary(
  val: { salaryMin?: number | null; salaryMax?: number | null },
  ctx: z.RefinementCtx,
) {
  if (val.salaryMin != null && (val.salaryMin < 0 || val.salaryMin > MAX_SALARY)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'salary_range_invalid',
      path: ['salaryMin'],
    });
  }
  if (val.salaryMax != null && (val.salaryMax < 0 || val.salaryMax > MAX_SALARY)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'salary_range_invalid',
      path: ['salaryMax'],
    });
  }
  if (val.salaryMin != null && val.salaryMax != null && val.salaryMin > val.salaryMax) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'salary_range_invalid',
      path: ['salaryMax'],
    });
  }
}

// ---- createJob (barrel input — no controller route in Stage 7) ----
export const createJobSchema = z
  .object({
    companyId: z.string().uuid(),
    roleTitle: z.string().trim().min(1).max(120),
    employmentType: z.enum(EMPLOYMENT_TYPES),
    workMode: z.enum(WORK_MODES),
    salaryMin: z.number().int().optional(),
    salaryMax: z.number().int().optional(),
    salaryCurrency: z.string().trim().length(3).toUpperCase().default('INR'),
    salaryPeriod: z.enum(SALARY_PERIODS).default('yearly'),
    visaSponsorship: z.boolean().default(false),
    description: z.string().trim().max(10000).optional(),
    urgency: z.enum(JOB_URGENCIES).default('none'),
    hiringContactId: z.string().uuid(),
    skills: z.array(skill).min(1).max(MAX_JOB_SKILLS),
    locations: z.array(location).max(MAX_JOB_LOCATIONS).optional(),
    status: z.enum(['draft', 'active']).default('draft'),
  })
  .superRefine(refineSalary);
export type CreateJobInput = z.infer<typeof createJobSchema>;

// ---- createJob body (POST /companies/:id/jobs — companyId comes from path) ----
export const createJobBodySchema = z
  .object({
    roleTitle: z.string().trim().min(1).max(120),
    employmentType: z.enum(EMPLOYMENT_TYPES),
    workMode: z.enum(WORK_MODES),
    salaryMin: z.number().int().optional(),
    salaryMax: z.number().int().optional(),
    salaryCurrency: z.string().trim().length(3).toUpperCase().default('INR'),
    salaryPeriod: z.enum(SALARY_PERIODS).default('yearly'),
    visaSponsorship: z.boolean().default(false),
    description: z.string().trim().max(10000).optional(),
    urgency: z.enum(JOB_URGENCIES).default('none'),
    hiringContactId: z.string().uuid(),
    skills: z.array(skill).min(1).max(MAX_JOB_SKILLS),
    locations: z.array(location).max(MAX_JOB_LOCATIONS).optional(),
    status: z.enum(['draft', 'active']).default('draft'),
  })
  .superRefine(refineSalary);
export type CreateJobBodyInput = z.infer<typeof createJobBodySchema>;
export class CreateJobBodyDto extends createZodDto(createJobBodySchema) {}

// ---- updateJob (PATCH /companies/:id/jobs/:jobId) — all fields optional ----
export const updateJobSchema = z
  .object({
    roleTitle: z.string().trim().min(1).max(120).optional(),
    employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
    workMode: z.enum(WORK_MODES).optional(),
    salaryMin: z.number().int().nullable().optional(),
    salaryMax: z.number().int().nullable().optional(),
    salaryCurrency: z.string().trim().length(3).toUpperCase().optional(),
    salaryPeriod: z.enum(SALARY_PERIODS).optional(),
    visaSponsorship: z.boolean().optional(),
    description: z.string().trim().max(10000).nullable().optional(),
    urgency: z.enum(JOB_URGENCIES).optional(),
    hiringContactId: z.string().uuid().optional(),
    skills: z.array(skill).min(1).max(MAX_JOB_SKILLS).optional(),
    locations: z.array(location).max(MAX_JOB_LOCATIONS).optional(),
  })
  .superRefine(refineSalary)
  .refine((v) => Object.keys(v).length > 0, { message: 'empty_update' });
export type UpdateJobInput = z.infer<typeof updateJobSchema>;
export class UpdateJobDto extends createZodDto(updateJobSchema) {}

// ---- setJobStatus (POST /companies/:id/jobs/:jobId/status) ----
export const setJobStatusSchema = z.object({
  to: z.enum(['active', 'paused', 'closed']),
});
export class SetJobStatusDto extends createZodDto(setJobStatusSchema) {}

// ---- Preferences (PUT /jobs/preferences) ----
export const putPreferencesSchema = z
  .object({
    // Required trio (spec empty-state gate).
    role: z.string().trim().min(1).max(120),
    workModes: z.array(z.enum(WORK_MODES)).min(1),
    jobTypes: z.array(z.enum(EMPLOYMENT_TYPES)).min(1),
    // Optional dimensions.
    location: z.string().trim().max(120).optional(),
    salaryMin: z.number().int().optional(),
    salaryMax: z.number().int().optional(),
    skills: z.array(skill).max(MAX_PREF_SKILLS).optional(),
    markets: z.array(z.string().trim().min(1).max(60)).max(MAX_PREF_MARKETS).optional(),
    experience: z.enum(EXPERIENCE_LEVELS).optional(),
    companySize: z.enum(COMPANY_SIZES).optional(),
    investmentStage: z.enum(INVESTMENT_STAGES).optional(),
    onlyRemote: z.boolean().optional(),
    onlyResponsive: z.boolean().optional(),
  })
  .superRefine(refineSalary);
export class PutPreferencesDto extends createZodDto(putPreferencesSchema) {}

// ---- Résumé (PUT /jobs/resume) ----
export const putResumeSchema = z.object({
  resumeMediaId: z.string().uuid(),
});
export class PutResumeDto extends createZodDto(putResumeSchema) {}

// ---- Apply (POST /jobs/:id/apply) ----
export const applySchema = z.object({
  coverLetter: z.string().trim().max(2000).optional(),
});
export class ApplyDto extends createZodDto(applySchema) {}

// ---- Report (POST /jobs/:id/report) ----
export const reportJobSchema = z.object({
  reason: z.string().trim().min(1).max(200),
  detail: z.string().trim().max(1000).optional(),
});
export class ReportJobDto extends createZodDto(reportJobSchema) {}

// ---- List / lists pagination ----
export const listJobsSchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export class ListJobsDto extends createZodDto(listJobsSchema) {}
