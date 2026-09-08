/**
 * Jobs (seeker) — personalised feed, saved / applied lists, detail, save / apply,
 * and preferences. Ported from the Expo app's `lib/jobs.ts` and reconciled
 * against the live backend (`backend/src/modules/jobs` — `jobs.controller`).
 *
 *   GET  /jobs                         → personalised feed { items, nextCursor, recommendations?, viewer? }
 *   GET  /jobs/saved                   → { items, nextCursor }
 *   GET  /jobs/applied                 → { items, nextCursor }
 *   GET  /jobs/:id                     → detail
 *   POST /jobs/:id/save                → { saved }
 *   POST /jobs/:id/apply  { coverLetter? }
 *   POST /jobs/:id/hide
 *   POST /jobs/:id/report { reason }
 *   GET  /jobs/preferences             → { preferencesSet, preferences }
 *   PUT  /jobs/preferences  { role, workModes[], jobTypes[], … }
 *
 * `client` is the object from `useApi()`.
 */

export const WORK_MODES = ['onsite', 'hybrid', 'remote']
export const WORK_MODE_LABELS = { onsite: 'On-site', hybrid: 'Hybrid', remote: 'Remote' }

export const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract', 'internship', 'freelance', 'co_founder']
export const EMPLOYMENT_LABELS = {
  full_time: 'Full-time', part_time: 'Part-time', contract: 'Contract',
  internship: 'Internship', freelance: 'Freelance', co_founder: 'Co-founder',
}

export const EXPERIENCE_LEVELS = ['fresher', '1-2', '3-5', '6-10', '15+']
export const EXPERIENCE_LABELS = { fresher: 'Fresher', '1-2': '1–2 yrs', '3-5': '3–5 yrs', '6-10': '6–10 yrs', '15+': '15+ yrs' }

export const COMPANY_SIZES = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1001-5000', '5000+']
export const COMPANY_SIZE_LABELS = {
  '1-10': '1–10', '11-50': '11–50', '51-200': '51–200', '201-500': '201–500',
  '501-1000': '501–1,000', '1001-5000': '1,001–5,000', '5000+': '5,000+',
}

export const INVESTMENT_STAGES = ['seed', 'series_a', 'series_b', 'growth', 'ipo', 'acquired']
export const INVESTMENT_STAGE_LABELS = {
  seed: 'Seed', series_a: 'Series A', series_b: 'Series B', growth: 'Growth', ipo: 'IPO', acquired: 'Acquired',
}

function timeAgo(iso) {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const s = Math.max(1, Math.floor((Date.now() - then) / 1000))
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`
  const h = Math.floor(s / 3600)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d}d ago`
  return new Date(iso).toLocaleDateString()
}

function compact(n) {
  if (n >= 1e7) return `${(n / 1e7).toFixed(1).replace(/\.0$/, '')}Cr`
  if (n >= 1e5) return `${(n / 1e5).toFixed(1).replace(/\.0$/, '')}L`
  if (n >= 1e3) return `${Math.round(n / 1e3)}K`
  return String(n)
}

const PERIOD_SUFFIX = { yearly: '/yr', monthly: '/mo', hourly: '/hr' }

function salaryLabel(salary, currency, period) {
  if (!salary || (salary.min == null && salary.max == null)) return 'Salary not disclosed'
  const cur = currency ? `${currency} ` : ''
  const suffix = period ? (PERIOD_SUFFIX[period] ?? '') : ''
  if (salary.min != null && salary.max != null) return `${cur}${compact(salary.min)}–${compact(salary.max)}${suffix}`
  const one = salary.min ?? salary.max
  return `${cur}${compact(one)}${suffix}`
}

function locationLabel(locations, workMode) {
  const first = (locations ?? [])[0]
  const loc = typeof first === 'string' ? first : first?.location
  if (loc) return loc
  return workMode === 'remote' ? 'Remote' : 'Location undisclosed'
}

const LOGO_COLORS = ['#5558F0', '#0A75A6', '#167F3D', '#B45309', '#7C3AED', '#DC2626']
export function logoColorFor(id = '') {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return LOGO_COLORS[Math.abs(h) % LOGO_COLORS.length]
}

/** ApiJobCard → the props the web `JobCard` component renders. */
export function mapJobCard(j) {
  const urgent = j.signals?.hiringUrgently ?? false
  return {
    id: j.jobId,
    title: j.roleTitle,
    company: {
      id: j.company?.id ?? null,
      name: j.company?.name ?? 'A company',
      tagline: j.company?.tagline ?? '',
      logo: j.company?.logoUrl ? `center / cover no-repeat url(${JSON.stringify(j.company.logoUrl)})` : logoColorFor(j.company?.id ?? j.jobId),
      sizeLabel: (j.company?.industryTags ?? []).slice(0, 2).join(' · '),
      tags: j.company?.industryTags ?? [],
    },
    workMode: WORK_MODE_LABELS[j.workMode] ?? j.workMode,
    employmentLabel: EMPLOYMENT_LABELS[j.employmentType] ?? j.employmentType,
    location: locationLabel(j.locations, j.workMode),
    salary: salaryLabel(j.salary, j.salaryCurrency, j.salaryPeriod),
    postedLabel: `Posted ${timeAgo(j.postedAt)}`,
    statusLabel: urgent ? 'Hiring urgently' : (j.signals?.recruiterActive ? 'Recruiter active' : 'Actively hiring'),
    statusColor: urgent ? 'amber' : 'jade',
    isSaved: j.viewer?.isSaved ?? false,
    hasApplied: j.viewer?.hasApplied ?? false,
    matchedSkills: j.match?.matchedSkills ?? j.viewer?.matchedKeywords ?? [],
    verifiedSkills: j.match?.matchedVerifiedSkills ?? [],
    matchScore: j.match?.score ?? null,
  }
}

/** ApiJobDetail → detail view-model (superset of the card). */
export function mapJobDetail(j) {
  return {
    ...mapJobCard(j),
    description: j.description ?? '',
    visaSponsorship: j.visaSponsorship ? 'Available' : 'Not available',
    skills: j.skills ?? [],
    hiringContact: j.hiringContact
      ? {
          userId: j.hiringContact.userId,
          name: j.hiringContact.name,
          role: j.hiringContact.headline ?? '',
          avatarUrl: j.hiringContact.avatarUrl ?? null,
          avatarColor: logoColorFor(j.hiringContact.userId ?? j.jobId),
        }
      : null,
  }
}

/** Applying is gated on a profile résumé — the server answers `resume_required` (422). */
export function isResumeRequired(err) {
  return /resume_required/i.test(String(err?.message ?? ''))
}

// ---- requests ----------------------------------------------------------

const withCursor = (path, cursor) => (cursor ? `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(cursor)}` : path)

export const listJobs = (client, cursor) => client.get(withCursor('/jobs', cursor))
export const listSavedJobs = (client, cursor) => client.get(withCursor('/jobs/saved', cursor))
export const listAppliedJobs = (client, cursor) => client.get(withCursor('/jobs/applied', cursor))
export const getJob = (client, id) => client.get(`/jobs/${id}`)
export const saveJob = (client, id) => client.post(`/jobs/${id}/save`, {})
export const applyToJob = (client, id, coverLetter) =>
  client.post(`/jobs/${id}/apply`, coverLetter ? { coverLetter } : {})
export const hideJob = (client, id) => client.post(`/jobs/${id}/hide`, {})
export const reportJob = (client, id, reason) => client.post(`/jobs/${id}/report`, { reason })
export const getJobPreferences = (client) => client.get('/jobs/preferences')
export const putJobPreferences = (client, body) => client.put('/jobs/preferences', body)
export const getJobResume = (client) => client.get('/jobs/resume')
export const putJobResume = (client, resumeMediaId) => client.put('/jobs/resume', { resumeMediaId })
