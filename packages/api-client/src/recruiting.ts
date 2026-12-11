/**
 * Recruiter console — the company "Job Dashboard" + ATS pipeline. Ported from
 * apps/web/src/services/recruiting.js, reconciled against `company.controller`
 * + `ApplicationsRecruiterController` + `InterviewsController`.
 *
 *   GET    /companies/:id/jobs/panel?tab=&window=&cursor=   → { items, nextCursor }
 *   GET    /companies/:id/jobs/:jobId/summary               → { job, counts, applicants }
 *   GET    /companies/:id/jobs/:jobId/applicants?status=&cursor=  → { items, nextCursor }
 *   POST   /companies/:id/jobs/:jobId/status  { to }
 *   DELETE /companies/:id/jobs/:jobId
 *   GET    /companies/:id/interviews?tab=&cursor=
 *   GET    /applications/:id                       → application detail
 *   PATCH  /applications/:id/status  { to }
 *   GET    /applications/:id/interviews
 *   POST   /applications/:id/interviews  { scheduledAt, durationMinutes?, mode?, locationOrLink?, notes? }
 *   PATCH  /interviews/:id  { status | scheduledAt | … }
 *
 * `client` is the object from `useApi()`.
 */
import type { ApiClient } from './client'

export const PANEL_TABS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'draft', label: 'Draft' },
  { key: 'closed', label: 'Closed' },
  { key: 'paused', label: 'Paused' },
]
export const PANEL_WINDOWS = [
  { key: '7', label: '7 days' },
  { key: '30', label: '30 days' },
  { key: '90', label: '90 days' },
  { key: 'all', label: 'All time' },
]

export const APPLICANT_TABS = [
  { key: 'all', label: 'All' },
  { key: 'new', label: 'New' },
  { key: 'shortlisted', label: 'Shortlisted' },
  { key: 'interview', label: 'Interview' },
  { key: 'rejected', label: 'Rejected' },
]

/** PATCH pipeline moves (can't set back to 'applied'). */
export const APPLICATION_ACTIONS = [
  { to: 'under_review', label: 'Move to review', color: 'neutral' },
  { to: 'shortlisted', label: 'Shortlist', color: 'success' },
  { to: 'interview', label: 'Move to interview', color: 'accent' },
  { to: 'offered', label: 'Make offer', color: 'success' },
  { to: 'rejected', label: 'Reject', color: 'error' },
] as const

export const INTERVIEW_TABS = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
]
export const INTERVIEW_MODES = [
  { key: 'online', label: 'Online' },
  { key: 'in_person', label: 'In person' },
]

const STATUS_META: Record<string, { label: string; color: string }> = {
  applied: { label: 'Applied', color: 'neutral' },
  new: { label: 'New', color: 'accent' },
  under_review: { label: 'In review', color: 'warning' },
  shortlisted: { label: 'Shortlisted', color: 'success' },
  interview: { label: 'Interview', color: 'accent' },
  offered: { label: 'Offer', color: 'success' },
  rejected: { label: 'Rejected', color: 'error' },
  hired: { label: 'Hired', color: 'success' },
}
export function statusMeta(status: string) {
  return STATUS_META[status] ?? { label: status, color: 'neutral' }
}

export function jobStatusMeta(status: string, urgency?: string) {
  if (urgency === 'hiring_urgently' && status === 'active') return { label: 'Hiring urgently', color: 'accent' }
  switch (status) {
    case 'active': return { label: 'Active', color: 'success' }
    case 'draft': return { label: 'In draft', color: 'neutral' }
    case 'paused': return { label: 'Paused', color: 'warning' }
    default: return { label: 'Closed', color: 'error' }
  }
}

export function summaryStats(counts: Record<string, number> = {}) {
  return [
    { label: 'Total', value: counts.total ?? 0, color: 'neutral' },
    { label: 'Shortlisted', value: counts.shortlisted ?? 0, color: 'success' },
    { label: 'In review', value: counts.under_review ?? 0, color: 'warning' },
    { label: 'Rejected', value: counts.rejected ?? 0, color: 'error' },
  ]
}

export function postedLabel(postedAt?: string, createdAt?: string) {
  const iso = postedAt ?? createdAt
  const then = new Date(iso as string).getTime()
  if (Number.isNaN(then)) return ''
  const days = Math.floor((Date.now() - then) / 86400000)
  if (days <= 0) return 'Posted today'
  if (days === 1) return 'Posted yesterday'
  if (days < 30) return `Posted ${days} days ago`
  return `Posted ${new Date(iso as string).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
}

export function interviewTimeLabel(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
}

/**
 * Applicant rows from `/summary` and `/applicants` carry the candidate under
 * `profile`; screens read `applicant`. Keep both so either name works.
 */
export function withApplicant(row: any) {
  return row && !row.applicant ? { ...row, applicant: row.profile ?? null } : row
}

export function applicantName(a: any) {
  return a?.name || 'Candidate'
}

// ---- requests --------------------------------------------------------

export const jobPanel = (client: ApiClient, companyId: string, { tab = 'all', window = 'all', cursor }: { tab?: string; window?: string; cursor?: string } = {}) => {
  const q = new URLSearchParams({ tab, window })
  if (cursor) q.set('cursor', cursor)
  return client.get(`/companies/${companyId}/jobs/panel?${q.toString()}`)
}
export const jobSummary = (client: ApiClient, companyId: string, jobId: string) =>
  client.get(`/companies/${companyId}/jobs/${jobId}/summary`)
export const listApplicants = (client: ApiClient, companyId: string, jobId: string, { status = 'all', cursor }: { status?: string; cursor?: string } = {}) => {
  const q = new URLSearchParams({ status })
  if (cursor) q.set('cursor', cursor)
  return client.get(`/companies/${companyId}/jobs/${jobId}/applicants?${q.toString()}`)
}
export const setJobStatus = (client: ApiClient, companyId: string, jobId: string, to: string) =>
  client.post(`/companies/${companyId}/jobs/${jobId}/status`, { to })
export const deleteJob = (client: ApiClient, companyId: string, jobId: string) =>
  client.del(`/companies/${companyId}/jobs/${jobId}`)
export const companyInterviews = (client: ApiClient, companyId: string, { tab = 'upcoming', cursor }: { tab?: string; cursor?: string } = {}) => {
  const q = new URLSearchParams({ tab })
  if (cursor) q.set('cursor', cursor)
  return client.get(`/companies/${companyId}/interviews?${q.toString()}`)
}

export const getApplication = (client: ApiClient, applicationId: string) => client.get(`/applications/${applicationId}`)
export const setApplicationStatus = (client: ApiClient, applicationId: string, to: string) =>
  client.patch(`/applications/${applicationId}/status`, { to })
export const applicationInterviews = (client: ApiClient, applicationId: string) =>
  client.get(`/applications/${applicationId}/interviews`)
export const scheduleInterview = (client: ApiClient, applicationId: string, body: Record<string, unknown>) =>
  client.post(`/applications/${applicationId}/interviews`, body)
export const patchInterview = (client: ApiClient, interviewId: string, body: Record<string, unknown>) =>
  client.patch(`/interviews/${interviewId}`, body)
