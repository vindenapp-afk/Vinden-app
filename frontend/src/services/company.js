/**
 * Company — profiles (view + follow), tabs, "my companies", create, and job
 * creation. Ported from the Expo app's `lib/company.ts`, reconciled against
 * `backend/src/modules/company` (`company.controller`).
 *
 *   GET   /companies/mine
 *   POST  /companies                     → { id }
 *   GET   /companies/:id                 → header
 *   PATCH /companies/:id
 *   POST  /companies/:id/follow  { following? }  → { following }
 *   GET   /companies/:id/overview | /about | /people | /jobs
 *   POST  /companies/:id/jobs   { …CreateJobBody }  → { jobId }
 *
 * `client` is the object from `useApi()`.
 */
import { mapJobCard } from './jobs.js'

export const COMPANY_SIZES = ['only_me', 's1_5', 's5_10', 's10_20', 's20_50', 's50_plus']
export const SIZE_LABELS = {
  only_me: 'Just me', s1_5: '1–5 employees', s5_10: '5–10 employees',
  s10_20: '10–20 employees', s20_50: '20–50 employees', s50_plus: '50+ employees',
}
export const COMPANY_TYPES = ['startup', 'smb', 'enterprise', 'education', 'non_profit']
export const TYPE_LABELS = {
  startup: 'Startup', smb: 'Small business', enterprise: 'Enterprise',
  education: 'Education', non_profit: 'Non-profit',
}
export const INVESTMENT_STAGES = ['seed', 'series_a', 'series_b', 'growth', 'ipo', 'acquired']
export const STAGE_LABELS = {
  seed: 'Seed', series_a: 'Series A', series_b: 'Series B', growth: 'Growth', ipo: 'IPO', acquired: 'Acquired',
}

// Job-creation enums (mirrors jobs/schemas/job.schema.ts)
export const EMPLOYMENT_TYPES = [
  { key: 'full_time', label: 'Full-time' },
  { key: 'part_time', label: 'Part-time' },
  { key: 'contract', label: 'Contract' },
  { key: 'internship', label: 'Internship' },
  { key: 'freelance', label: 'Freelance' },
  { key: 'co_founder', label: 'Co-founder' },
]
export const WORK_MODES = [
  { key: 'remote', label: 'Remote' },
  { key: 'hybrid', label: 'Hybrid' },
  { key: 'onsite', label: 'On-site' },
]

export function compactCount(n) {
  const v = Number(n) || 0
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(v)
}

const LOGO_COLORS = ['#5558F0', '#0A75A6', '#167F3D', '#B45309', '#7C3AED', '#DC2626']
export function logoColorFor(id = '') {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return LOGO_COLORS[Math.abs(h) % LOGO_COLORS.length]
}

/** ApiCompanyHeader → a flat VM for the company profile header. */
export function mapCompanyHeader(c) {
  return {
    id: c.id,
    name: c.name,
    tagline: c.tagline ?? '',
    description: c.description ?? '',
    logo: c.logoUrl ? `center / cover no-repeat url(${JSON.stringify(c.logoUrl)})` : logoColorFor(c.id),
    banner: c.bannerUrl ?? null,
    industryTags: c.industryTags ?? [],
    locations: c.locations ?? [],
    employeeCount: c.employeeCount ?? 0,
    followerCount: c.followerCount ?? 0,
    isVerified: c.isVerified ?? false,
    isFollowing: c.viewer?.isFollowing ?? false,
    myRole: c.viewer?.role ?? null,
    mutualConnections: c.mutualConnections?.count ?? (typeof c.mutualConnections === 'number' ? c.mutualConnections : 0),
  }
}

export function mapCompanyListItem(c) {
  return {
    id: c.id,
    name: c.name,
    tagline: c.tagline ?? '',
    logo: c.logoUrl ? `center / cover no-repeat url(${JSON.stringify(c.logoUrl)})` : logoColorFor(c.id),
    industryTags: c.industryTags ?? [],
    followerCount: c.followerCount ?? 0,
    memberCount: c.memberCount ?? 0,
  }
}

// ---- requests --------------------------------------------------------

export const listMyCompanies = (client) => client.get('/companies/mine')
export const createCompany = (client, body) => client.post('/companies', body)
export const getCompany = (client, id) => client.get(`/companies/${id}`)
export const updateCompany = (client, id, body) => client.patch(`/companies/${id}`, body)
export const followCompany = (client, id, following) =>
  client.post(`/companies/${id}/follow`, following === undefined ? {} : { following })
export const companyOverview = (client, id) => client.get(`/companies/${id}/overview`)
export const companyAbout = (client, id) => client.get(`/companies/${id}/about`)
export const companyPeople = (client, id) => client.get(`/companies/${id}/people`)
export const companyJobs = (client, id, cursor) =>
  client.get(`/companies/${id}/jobs${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`)
export const createCompanyJob = (client, companyId, body) =>
  client.post(`/companies/${companyId}/jobs`, body)

export { mapJobCard }
