/**
 * Jobs — personalised job feed + saved/applied lists, detail, apply/save, and preferences,
 * wired to src/modules/jobs. The feed (GET /jobs) is personalised to the user's saved
 * preferences (no query filters); the Job Preferences form drives it. Company logos aren't shown
 * unless the DTO resolves a logoUrl.
 */
import { useCallback } from 'react';
import { useApiClient } from './api';

export const WORK_MODES = ['onsite', 'hybrid', 'remote'] as const;
export type WorkMode = (typeof WORK_MODES)[number];
export const WORK_MODE_LABELS: Record<WorkMode, string> = { onsite: 'On-site', hybrid: 'Hybrid', remote: 'Remote' };

export const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract', 'internship', 'freelance', 'co_founder'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export const EMPLOYMENT_LABELS: Record<EmploymentType, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  internship: 'Internship',
  freelance: 'Freelance',
  co_founder: 'Co-founder',
};

export const EXPERIENCE_LEVELS = ['fresher', '1-2', '3-5', '6-10', '15+'] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];
export const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  fresher: 'Fresher',
  '1-2': '1–2 yrs',
  '3-5': '3–5 yrs',
  '6-10': '6–10 yrs',
  '15+': '15+ yrs',
};

/**
 * PREFERENCE company-size buckets — these are NOT the company-profile buckets
 * (`only_me`/`s1_5`/…). `putPreferencesSchema.companySize` only accepts these
 * values; the server maps them onto the company buckets via PREF_TO_COMPANY_SIZE.
 * Sending the company buckets here 422s the whole preferences save.
 */
export const COMPANY_SIZES = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1001-5000', '5000+'] as const;
export type CompanySize = (typeof COMPANY_SIZES)[number];
export const COMPANY_SIZE_LABELS: Record<CompanySize, string> = {
  '1-10': '1–10',
  '11-50': '11–50',
  '51-200': '51–200',
  '201-500': '201–500',
  '501-1000': '501–1,000',
  '1001-5000': '1,001–5,000',
  '5000+': '5,000+',
};

export const INVESTMENT_STAGES = ['seed', 'series_a', 'series_b', 'growth', 'ipo', 'acquired'] as const;
export type InvestmentStage = (typeof INVESTMENT_STAGES)[number];
export const INVESTMENT_STAGE_LABELS: Record<InvestmentStage, string> = {
  seed: 'Seed',
  series_a: 'Series A',
  series_b: 'Series B',
  growth: 'Growth',
  ipo: 'IPO',
  acquired: 'Acquired',
};

export type ApiSalary = { min: number | null; max: number | null } | null;

/**
 * Present only on the ranked feed — i.e. when the viewer has enough evidence
 * (verified work skills, résumé keywords, claimed skills) to build a match
 * profile. `matchedVerifiedSkills` is the subset backed by Vinden verification.
 */
export type ApiJobMatch = {
  score: number;
  matchedSkills: string[];
  matchedVerifiedSkills: string[];
  family: string | null;
  breakdown: { semantic: number; lexical: number; recency: number; signals: number; familyFactor: number };
};

export type ApiJobCard = {
  jobId: string;
  roleTitle: string;
  company: { id: string; name: string; logoUrl: string | null; tagline: string | null; industryTags: string[] };
  workMode: string;
  employmentType: string;
  locations: (string | { location: string })[];
  salary: ApiSalary;
  salaryCurrency: string | null;
  salaryPeriod: string | null;
  urgency: string;
  postedAt: string;
  status: string;
  signals: { recruiterActive: boolean; hiringUrgently: boolean; screeningStarted: boolean };
  viewer: { isSaved: boolean; hasApplied: boolean; matchedKeywords: string[] };
  match?: ApiJobMatch;
};

export type ApiJobDetail = ApiJobCard & {
  description: string | null;
  visaSponsorship: boolean;
  skills: string[];
  hiringContact: { userId: string; name: string; avatarUrl: string | null; headline: string | null } | null;
};

export type JobFeedResponse = {
  items: ApiJobCard[];
  nextCursor?: string;
  recommendations?: ApiJobCard[];
  viewer?: {
    resumeUploaded: boolean;
    resumeStatus: string | null;
    preferencesSet: boolean;
    /** Null when the feed fell back to recency — the viewer has too little evidence to rank on. */
    matchProfile: { skillCount: number; verifiedSkillCount: number; semantic: boolean } | null;
  };
};

export type JobPreferences = {
  role: string;
  location?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  skills?: string[];
  workModes: WorkMode[];
  markets?: string[];
  jobTypes: EmploymentType[];
  experience?: ExperienceLevel | null;
  companySize?: CompanySize | null;
  investmentStage?: InvestmentStage | null;
  onlyRemote?: boolean;
  onlyResponsive?: boolean;
};

export type JobCardVM = {
  id: string;
  roleTitle: string;
  companyId: string; // opens the company page
  companyName: string;
  companyLogo?: string;
  companyTagline: string;
  workModeLabel: string;
  employmentLabel: string;
  locationLabel: string;
  salaryLabel: string;
  postedLabel: string;
  urgent: boolean;
  recruiterActive: boolean;
  isSaved: boolean;
  hasApplied: boolean;
  matchedSkills: string[];
  /** Matched skills backed by a verified work — rendered as the strongest signal. */
  verifiedSkills: string[];
  accent: 'success' | 'error' | 'warning' | 'accent';
};

export type JobDetailVM = JobCardVM & {
  description: string;
  visaSponsorship: boolean;
  skills: string[];
  hiringContactName: string | null;
  hiringContactRole: string | null;
  hiringContactAvatar?: string;
};

const ACCENTS: JobCardVM['accent'][] = ['success', 'error', 'warning', 'accent'];
function accentFor(id: string): JobCardVM['accent'] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return ACCENTS[h % ACCENTS.length];
}

function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const s = Math.max(1, Math.floor((Date.now() - then) / 1000));
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  const h = Math.floor(s / 3600);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

function compact(n: number): string {
  if (n >= 1e7) return `${(n / 1e7).toFixed(1).replace(/\.0$/, '')}Cr`;
  if (n >= 1e5) return `${(n / 1e5).toFixed(1).replace(/\.0$/, '')}L`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}K`;
  return String(n);
}

const PERIOD_SUFFIX: Record<string, string> = { yearly: '/yr', monthly: '/mo', hourly: '/hr' };

function salaryLabel(salary: ApiSalary, currency: string | null, period: string | null): string {
  if (!salary || (salary.min == null && salary.max == null)) return 'Salary not disclosed';
  const cur = currency ? `${currency} ` : '';
  const suffix = period ? PERIOD_SUFFIX[period] ?? '' : '';
  if (salary.min != null && salary.max != null) return `${cur}${compact(salary.min)}–${compact(salary.max)}${suffix}`;
  const one = salary.min ?? salary.max!;
  return `${cur}${compact(one)}${suffix}`;
}

function locationLabel(locations: ApiJobCard['locations'], workMode: string): string {
  const first = locations[0];
  const loc = typeof first === 'string' ? first : first?.location;
  if (loc) return loc;
  return workMode === 'remote' ? 'Remote' : '';
}

export function mapJobCard(j: ApiJobCard): JobCardVM {
  return {
    id: j.jobId,
    roleTitle: j.roleTitle,
    companyId: j.company.id,
    companyName: j.company.name,
    companyLogo: j.company.logoUrl ?? undefined,
    companyTagline: j.company.tagline ?? '',
    workModeLabel: WORK_MODE_LABELS[j.workMode as WorkMode] ?? j.workMode,
    employmentLabel: EMPLOYMENT_LABELS[j.employmentType as EmploymentType] ?? j.employmentType,
    locationLabel: locationLabel(j.locations, j.workMode),
    salaryLabel: salaryLabel(j.salary, j.salaryCurrency, j.salaryPeriod),
    postedLabel: timeAgo(j.postedAt),
    urgent: j.signals?.hiringUrgently ?? false,
    recruiterActive: j.signals?.recruiterActive ?? false,
    isSaved: j.viewer?.isSaved ?? false,
    hasApplied: j.viewer?.hasApplied ?? false,
    // The ranked feed's `match` is the richer signal — it spans verified work
    // skills AND résumé keywords. `viewer.matchedKeywords` is résumé-only, so
    // it's the fallback for the unranked (recency) feed.
    matchedSkills: j.match?.matchedSkills ?? j.viewer?.matchedKeywords ?? [],
    verifiedSkills: j.match?.matchedVerifiedSkills ?? [],
    accent: accentFor(j.jobId),
  };
}

export function mapJobDetail(j: ApiJobDetail): JobDetailVM {
  return {
    ...mapJobCard(j),
    description: j.description ?? '',
    visaSponsorship: j.visaSponsorship,
    skills: j.skills ?? [],
    hiringContactName: j.hiringContact?.name ?? null,
    hiringContactRole: j.hiringContact?.headline ?? null,
    hiringContactAvatar: j.hiringContact?.avatarUrl ?? undefined,
  };
}

/** Best-effort fields lifted off the résumé to pre-fill Job Preferences. */
export type ResumeSuggestions = {
  role?: string;
  location?: string;
  yearsExperience?: number;
};

/** GET /jobs/resume — `uploaded:false` before the first upload, else the parse state. */
export type ResumeState =
  | { uploaded: false }
  | {
      uploaded: true;
      resumeMediaId: string;
      fileUrl: string | null;
      /** 'ready' once parsed — the worker's terminal success state. */
      status: 'processing' | 'ready' | 'failed' | string;
      keywords: string[];
      suggestions: ResumeSuggestions;
      failureReason: string | null;
      parsedAt: string | null;
    };

/**
 * Résumé years → the preference bucket. The buckets skip 11–14, so anything
 * above 10 lands in the top one rather than being dropped.
 */
export function experienceBucketFor(years: number): ExperienceLevel {
  if (years <= 0) return 'fresher';
  if (years <= 2) return '1-2';
  if (years <= 5) return '3-5';
  if (years <= 10) return '6-10';
  return '15+';
}

/**
 * Applying is gated on a profile résumé — the server answers `resume_required`
 * (422) when there is none. Detect it so callers can send the user to upload one
 * instead of surfacing the raw error code.
 */
export function isResumeRequired(err: unknown): boolean {
  return /resume_required/i.test(String((err as { message?: string } | null)?.message ?? ''));
}

export function useJobs() {
  const { get, post, put } = useApiClient();

  const list = useCallback((): Promise<JobFeedResponse> => get('/jobs'), [get]);
  const saved = useCallback((): Promise<JobFeedResponse> => get('/jobs/saved'), [get]);
  const applied = useCallback((): Promise<JobFeedResponse> => get('/jobs/applied'), [get]);
  const getJob = useCallback((id: string): Promise<ApiJobDetail> => get(`/jobs/${id}`), [get]);
  const save = useCallback((id: string): Promise<{ saved: boolean }> => post(`/jobs/${id}/save`), [post]);
  const apply = useCallback((id: string): Promise<unknown> => post(`/jobs/${id}/apply`, {}), [post]);
  const hide = useCallback((id: string): Promise<unknown> => post(`/jobs/${id}/hide`), [post]);
  const report = useCallback((id: string, reason: string): Promise<unknown> => post(`/jobs/${id}/report`, { reason }), [post]);
  const getPreferences = useCallback(
    (): Promise<{ preferencesSet: boolean; preferences: JobPreferences | null }> => get('/jobs/preferences'),
    [get],
  );
  const savePreferences = useCallback((body: JobPreferences): Promise<unknown> => put('/jobs/preferences', body), [put]);
  const getResume = useCallback((): Promise<ResumeState> => get('/jobs/resume'), [get]);
  const saveResume = useCallback(
    (resumeMediaId: string): Promise<ResumeState> => put('/jobs/resume', { resumeMediaId }),
    [put],
  );

  return {
    list,
    saved,
    applied,
    getJob,
    save,
    apply,
    hide,
    report,
    getPreferences,
    savePreferences,
    getResume,
    saveResume,
  };
}
