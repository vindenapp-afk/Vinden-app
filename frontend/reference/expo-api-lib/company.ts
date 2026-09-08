/**
 * Company — company profiles (view + follow), tabs, "my companies", create.
 * Wired to src/modules/company.
 *   GET   /companies/mine                → { items }
 *   POST  /companies                     → create
 *   GET   /companies/:id                 → header (logoUrl/bannerUrl resolved)
 *   POST  /companies/:id/follow          → { isFollowing }
 *   GET   /companies/:id/overview        → { highlights, posts, blogs, communities }
 *   GET   /companies/:id/about           → about detail (culture media urls resolved)
 *   GET   /companies/:id/people          → { teamMembers, peopleYouMayKnow, nextCursor }
 *   GET   /companies/:id/jobs            → { items: ApiJobCard[], nextCursor } (jobs feed shape)
 *   GET   /companies/:id/interviews      → recruiter-gated schedule (members only)
 */
import { useCallback, useMemo } from 'react';
import { useApiClient } from './api';
import type { ApiJobCard } from './jobs';

export type CompanySize = 'only_me' | 's1_5' | 's5_10' | 's10_20' | 's20_50' | 's50_plus';
export type CompanyType = 'startup' | 'smb' | 'enterprise' | 'education' | 'non_profit';
export type InvestmentStage = 'seed' | 'series_a' | 'series_b' | 'growth' | 'ipo' | 'acquired';
export type SocialPlatform = 'linkedin' | 'x' | 'instagram' | 'github';
export type MemberRole = 'admin' | 'moderator' | 'member';

export const SIZE_LABELS: Record<CompanySize, string> = {
  only_me: 'Just me',
  s1_5: '1–5 employees',
  s5_10: '5–10 employees',
  s10_20: '10–20 employees',
  s20_50: '20–50 employees',
  s50_plus: '50+ employees',
};
export const TYPE_LABELS: Record<CompanyType, string> = {
  startup: 'Startup',
  smb: 'Small business',
  enterprise: 'Enterprise',
  education: 'Education',
  non_profit: 'Non-profit',
};
export const STAGE_LABELS: Record<InvestmentStage, string> = {
  seed: 'Seed',
  series_a: 'Series A',
  series_b: 'Series B',
  growth: 'Growth',
  ipo: 'IPO',
  acquired: 'Acquired',
};
export const COMPANY_SIZES: CompanySize[] = ['only_me', 's1_5', 's5_10', 's10_20', 's20_50', 's50_plus'];
export const COMPANY_TYPES: CompanyType[] = ['startup', 'smb', 'enterprise', 'education', 'non_profit'];

export type ApiCompanyHeader = {
  id: string;
  name: string;
  tagline: string | null;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  industryTags: string[];
  locations: string[];
  employeeCount: number;
  followerCount: number;
  isVerified: boolean;
  viewer: { isFollowing: boolean; role: MemberRole | null };
  mutualConnections: number;
};

export type ApiCompanyListItem = {
  id: string;
  name: string;
  tagline: string | null;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  industryTags: string[];
  followerCount: number;
  memberCount: number;
};

export type RailItem = {
  postId: string;
  postType: string;
  contentText: string | null;
  createdAt: string;
  job: { jobId: string; roleTitle?: string; status?: string; available: boolean } | null;
};

export type ApiCompanyOverview = {
  highlights: RailItem[];
  posts: RailItem[];
  blogs: RailItem[];
  communities: unknown[];
};

export type ApiCompanyAbout = {
  description: string | null;
  industryTags: string[];
  locations: string[];
  size: CompanySize | null;
  companyType: CompanyType | null;
  investmentStage: InvestmentStage | null;
  websiteUrl: string | null;
  socialLinks: { platform: string; url: string }[];
  benefits: string[];
  cultureMedia: { mediaId: string; url: string | null }[];
  followerCount: number;
  memberCount: number;
};

export type ApiTeamMember = {
  userId: string;
  username: string | null;
  name: string;
  avatarUrl: string | null;
  headline: string | null;
  role: MemberRole;
  viewer: { isConnected: boolean; hasPendingRequest: boolean; isSelf: boolean };
};

export type ApiCompanyPeople = {
  teamMembers: ApiTeamMember[];
  peopleYouMayKnow: ApiTeamMember[];
  nextCursor?: string;
};

export type CreateCompanyBody = {
  name: string;
  tagline?: string;
  description?: string;
  industryTags?: string[];
  size?: CompanySize;
  companyType?: CompanyType;
  websiteUrl?: string;
  investmentStage?: InvestmentStage;
  locations?: string[];
  benefits?: string[];
};

export function compactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

export type CreateJobBody = {
  roleTitle: string;
  employmentType: 'full_time' | 'part_time' | 'contract' | 'internship' | 'freelance' | 'co_founder';
  workMode: 'onsite' | 'hybrid' | 'remote';
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  salaryPeriod?: 'yearly' | 'monthly' | 'hourly';
  visaSponsorship?: boolean;
  description?: string;
  urgency?: 'none' | 'hiring_urgently';
  hiringContactId: string;
  skills: string[];
  locations?: string[];
  status?: 'draft' | 'active';
};

export const EMPLOYMENT_TYPES: { key: CreateJobBody['employmentType']; label: string }[] = [
  { key: 'full_time', label: 'Full-time' },
  { key: 'part_time', label: 'Part-time' },
  { key: 'contract', label: 'Contract' },
  { key: 'internship', label: 'Internship' },
  { key: 'freelance', label: 'Freelance' },
  { key: 'co_founder', label: 'Co-founder' },
];

export const WORK_MODES: { key: CreateJobBody['workMode']; label: string }[] = [
  { key: 'remote', label: 'Remote' },
  { key: 'hybrid', label: 'Hybrid' },
  { key: 'onsite', label: 'On-site' },
];

export function useCompany() {
  const { get, post } = useApiClient();

  const mine = useCallback((): Promise<{ items: ApiCompanyListItem[] }> => get('/companies/mine'), [get]);
  const create = useCallback(
    (body: CreateCompanyBody): Promise<{ id: string }> => post('/companies', body),
    [post],
  );
  const getCompany = useCallback((id: string): Promise<ApiCompanyHeader> => get(`/companies/${id}`), [get]);
  /** `following` is the desired state — the call is idempotent, so a retry is safe. */
  const toggleFollow = useCallback(
    (id: string, following: boolean): Promise<{ following: boolean }> =>
      post(`/companies/${id}/follow`, { following }),
    [post],
  );
  const overview = useCallback((id: string): Promise<ApiCompanyOverview> => get(`/companies/${id}/overview`), [get]);
  const about = useCallback((id: string): Promise<ApiCompanyAbout> => get(`/companies/${id}/about`), [get]);
  const people = useCallback((id: string): Promise<ApiCompanyPeople> => get(`/companies/${id}/people`), [get]);
  const jobs = useCallback(
    (id: string, cursor?: string): Promise<{ items: ApiJobCard[]; nextCursor?: string }> =>
      get(`/companies/${id}/jobs${cursor ? `?cursor=${cursor}` : ''}`),
    [get],
  );

  // Memoized so a caller holding the whole object can safely put it in a
  // dependency array (see the note in lib/profile.ts).
  const createJob = useCallback(
    (companyId: string, body: CreateJobBody): Promise<{ jobId: string }> =>
      post(`/companies/${companyId}/jobs`, body),
    [post],
  );

  return useMemo(
    () => ({ mine, create, getCompany, toggleFollow, overview, about, people, jobs, createJob }),
    [mine, create, getCompany, toggleFollow, overview, about, people, jobs, createJob],
  );
}
