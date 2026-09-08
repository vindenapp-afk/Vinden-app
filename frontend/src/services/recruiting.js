/**
 * Recruiter console — the company "Job Dashboard" + ATS pipeline. Ported from
 * the Expo app's `lib/recruiting.ts`, reconciled against `company.controller`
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
  { to: 'under_review', label: 'Move to review', color: 'gray' },
  { to: 'shortlisted', label: 'Shortlist', color: 'green' },
  { to: 'interview', label: 'Move to interview', color: 'indigo' },
  { to: 'offered', label: 'Make offer', color: 'green' },
  { to: 'rejected', label: 'Reject', color: 'red' },
]

export const INTERVIEW_TABS = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
]
export const INTERVIEW_MODES = [
  { key: 'online', label: 'Online' },
  { key: 'in_person', label: 'In person' },
]

const STATUS_META = {
  applied: { label: 'Applied', color: 'gray' },
  new: { label: 'New', color: 'blue' },
  under_review: { label: 'In review', color: 'amber' },
  shortlisted: { label: 'Shortlisted', color: 'green' },
  interview: { label: 'Interview', color: 'indigo' },
  offered: { label: 'Offer', color: 'green' },
  rejected: { label: 'Rejected', color: 'red' },
  hired: { label: 'Hired', color: 'green' },
}
export function statusMeta(status) {
  return STATUS_META[status] ?? { label: status, color: 'gray' }
}

export function jobStatusMeta(status, urgency) {
  if (urgency === 'hiring_urgently' && status === 'active') return { label: 'Hiring urgently', color: 'indigo' }
  switch (status) {
    case 'active': return { label: 'Active', color: 'green' }
    case 'draft': return { label: 'In draft', color: 'gray' }
    case 'paused': return { label: 'Paused', color: 'amber' }
    default: return { label: 'Closed', color: 'red' }
  }
}

export function summaryStats(counts = {}) {
  return [
    { label: 'Total', value: counts.total ?? 0, color: 'gray' },
    { label: 'Shortlisted', value: counts.shortlisted ?? 0, color: 'green' },
    { label: 'In review', value: counts.under_review ?? 0, color: 'amber' },
    { label: 'Rejected', value: counts.rejected ?? 0, color: 'red' },
  ]
}

export function postedLabel(postedAt, createdAt) {
  const iso = postedAt ?? createdAt
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const days = Math.floor((Date.now() - then) / 86400000)
  if (days <= 0) return 'Posted today'
  if (days === 1) return 'Posted yesterday'
  if (days < 30) return `Posted ${days} days ago`
  return `Posted ${new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
}

export function interviewTimeLabel(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
}

export function applicantName(a) {
  return a?.name || 'Candidate'
}

// ---- requests --------------------------------------------------------

export const jobPanel = (client, companyId, { tab = 'all', window = 'all', cursor } = {}) => {
  const q = new URLSearchParams({ tab, window })
  if (cursor) q.set('cursor', cursor)
  return client.get(`/companies/${companyId}/jobs/panel?${q.toString()}`)
}
export const jobSummary = (client, companyId, jobId) =>
  client.get(`/companies/${companyId}/jobs/${jobId}/summary`)
export const listApplicants = (client, companyId, jobId, { status = 'all', cursor } = {}) => {
  const q = new URLSearchParams({ status })
  if (cursor) q.set('cursor', cursor)
  return client.get(`/companies/${companyId}/jobs/${jobId}/applicants?${q.toString()}`)
}
export const setJobStatus = (client, companyId, jobId, to) =>
  client.post(`/companies/${companyId}/jobs/${jobId}/status`, { to })
export const deleteJob = (client, companyId, jobId) =>
  client.del(`/companies/${companyId}/jobs/${jobId}`)
export const companyInterviews = (client, companyId, { tab = 'upcoming', cursor } = {}) => {
  const q = new URLSearchParams({ tab })
  if (cursor) q.set('cursor', cursor)
  return client.get(`/companies/${companyId}/interviews?${q.toString()}`)
}

export const getApplication = (client, applicationId) => client.get(`/applications/${applicationId}`)
export const setApplicationStatus = (client, applicationId, to) =>
  client.patch(`/applications/${applicationId}/status`, { to })
export const applicationInterviews = (client, applicationId) =>
  client.get(`/applications/${applicationId}/interviews`)
export const scheduleInterview = (client, applicationId, body) =>
  client.post(`/applications/${applicationId}/interviews`, body)
export const patchInterview = (client, interviewId, body) =>
  client.patch(`/interviews/${interviewId}`, body)
