/**
 * Recruiter console (company "Job Dashboard") — wired to the company recruiting routes.
 *   GET /companies/:id/jobs/panel                 → { items, nextCursor }  (Job Panel)
 *   GET /companies/:id/jobs/:jobId/summary        → { job, counts, applicants }  (Job View)
 *   GET /companies/:id/jobs/:jobId/applicants     → { items, nextCursor }  (Applicants)
 *   POST /companies/:id/jobs/:jobId/status        → set active/draft/closed/paused
 *   DELETE /companies/:id/jobs/:jobId             → remove
 * All are recruiter-gated server-side (company admin/member).
 */
import { useCallback, useMemo } from 'react';
import { useApiClient } from './api';

export type PanelTab = 'all' | 'active' | 'draft' | 'closed' | 'paused';
export type PanelWindow = '7' | '30' | '90' | 'all';
export const PANEL_TABS: { key: PanelTab; label: string }[] = [
  { key: 'all', label: 'All Jobs' },
  { key: 'active', label: 'Active' },
  { key: 'draft', label: 'In Draft' },
  { key: 'closed', label: 'Closed' },
  { key: 'paused', label: 'Paused' },
];
export const PANEL_WINDOWS: { key: PanelWindow; label: string }[] = [
  { key: '7', label: '7 Days' },
  { key: '30', label: '30 Days' },
  { key: '90', label: '90 Days' },
  { key: 'all', label: 'All Time' },
];

export type JobStatus = 'active' | 'draft' | 'closed' | 'paused';

export type ApiPanelJob = {
  jobId: string;
  roleTitle: string;
  status: JobStatus;
  urgency: string; // 'none' | 'hiring_urgently' | ...
  applicantCount: number;
  postedAt: string | null;
  createdAt: string;
  hiringContact: { userId: string; name: string | null; avatarUrl: string | null } | null;
};

export type ApiApplicant = {
  applicationId: string;
  status: string; // applied | under_review | shortlisted | interview | rejected | hired
  appliedAt: string;
  applicant: {
    userId: string;
    name: string | null;
    avatarUrl: string | null;
    headline: string | null;
    currentRole: string | null;
  } | null;
};

export type ApplicantCounts = Record<string, number>; // total, applied, under_review, shortlisted, interview, rejected, hired

export type ApiJobSummary = {
  job: { jobId: string; roleTitle: string; status: JobStatus; urgency: string; postedAt: string | null; createdAt: string };
  counts: ApplicantCounts;
  applicants: ApiApplicant[];
};

/** The four headline stats shown on the Job View (Figma) → {label, count, DS color}. */
export function summaryStats(counts: ApplicantCounts): { label: string; value: number; color: 'neutral' | 'success' | 'warning' | 'error' }[] {
  return [
    { label: 'Total applicants', value: counts.total ?? 0, color: 'neutral' },
    { label: 'Shortlisted', value: counts.shortlisted ?? 0, color: 'success' },
    { label: 'In review', value: counts.under_review ?? 0, color: 'warning' },
    { label: 'Rejected', value: counts.rejected ?? 0, color: 'error' },
  ];
}

export type ApplicantStatusTab = 'all' | 'new' | 'shortlisted' | 'interview' | 'rejected';
export const APPLICANT_TABS: { key: ApplicantStatusTab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'new', label: 'New' },
  { key: 'shortlisted', label: 'Shortlisted' },
  { key: 'interview', label: 'Interview' },
  { key: 'rejected', label: 'Rejected' },
];

/** Status → { label, DS color } for the panel/job cards. */
export type ApplicantSnapshot = {
  userId: string;
  name: string | null;
  headline: string | null;
  location: string | null;
  about: string | null;
  avatarUrl: string | null;
  connectionCount: number;
  experiences: { jobTitle: string; company: string | null; employmentType: string | null; startDate: string | null; endDate: string | null; isCurrent: boolean }[];
  educations: { institution: string; degree: string | null; course: string | null; startDate: string | null; endDate: string | null }[];
  skills: string[];
  socialLinks: { platform: string; url: string }[];
  portfolios: { postId: string; title: string | null; shortDescription: string | null; workType: string | null }[];
};

export type ApiApplicationDetail = {
  applicationId: string;
  status: string;
  appliedAt: string;
  job: { jobId: string; roleTitle: string; companyId: string };
  profile: ApplicantSnapshot | null;
  interviews: { id: string; scheduledAt: string; durationMinutes: number; mode: string; status: string }[];
};

/** PATCH target statuses (recruiter pipeline moves). */
export const APPLICATION_ACTIONS: { to: 'shortlisted' | 'interview' | 'offered' | 'rejected' | 'under_review'; label: string; color: 'success' | 'accent' | 'warning' | 'error' | 'neutral' }[] = [
  { to: 'shortlisted', label: 'Shortlist', color: 'success' },
  { to: 'interview', label: 'Move to interview', color: 'accent' },
  { to: 'offered', label: 'Make offer', color: 'success' },
  { to: 'rejected', label: 'Reject', color: 'error' },
];

export type InterviewTab = 'upcoming' | 'completed' | 'cancelled';
export const INTERVIEW_TABS: { key: InterviewTab; label: string }[] = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
];
export const INTERVIEW_MODES: { key: 'online' | 'in_person'; label: string }[] = [
  { key: 'online', label: 'Online' },
  { key: 'in_person', label: 'In person' },
];

export type ApiInterview = {
  interviewId: string;
  applicationId: string;
  scheduledAt: string;
  durationMinutes: number;
  mode: string;
  status: string;
  assignedTo: string | null;
  roleTitle: string;
  candidate: { userId: string; name: string | null; headline: string | null; connectionCount: number };
};

export type ScheduleInterviewBody = {
  scheduledAt: string; // ISO
  durationMinutes?: number;
  mode?: 'online' | 'in_person';
  locationOrLink?: string;
  notes?: string;
};

export function interviewTimeLabel(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

export function jobStatusMeta(status: JobStatus, urgency: string): { label: string; color: 'success' | 'neutral' | 'warning' | 'error' | 'accent' } {
  if (urgency === 'hiring_urgently' && status === 'active') return { label: 'Hiring urgently', color: 'accent' };
  switch (status) {
    case 'active':
      return { label: 'Active', color: 'success' };
    case 'draft':
      return { label: 'In draft', color: 'neutral' };
    case 'paused':
      return { label: 'Hiring paused', color: 'warning' };
    case 'closed':
    default:
      return { label: 'Closed', color: 'error' };
  }
}

export function postedLabel(postedAt: string | null, createdAt: string): string {
  const iso = postedAt ?? createdAt;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const days = Math.floor((Date.now() - then) / 86400000);
  if (days <= 0) return 'Posted today';
  if (days === 1) return 'Posted yesterday';
  if (days < 30) return `Posted ${days} days ago`;
  return `Posted ${new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}

export function useRecruiting() {
  const { get, post, patch, delete: del } = useApiClient();

  const jobPanel = useCallback(
    (companyId: string, tab: PanelTab, window: PanelWindow, cursor?: string): Promise<{ items: ApiPanelJob[]; nextCursor?: string }> => {
      const q = new URLSearchParams({ tab, window });
      if (cursor) q.set('cursor', cursor);
      return get(`/companies/${companyId}/jobs/panel?${q.toString()}`);
    },
    [get],
  );

  const jobSummary = useCallback(
    (companyId: string, jobId: string): Promise<ApiJobSummary> => get(`/companies/${companyId}/jobs/${jobId}/summary`),
    [get],
  );

  const applicants = useCallback(
    (companyId: string, jobId: string, status: ApplicantStatusTab, cursor?: string): Promise<{ items: ApiApplicant[]; nextCursor?: string }> => {
      const q = new URLSearchParams({ status });
      if (cursor) q.set('cursor', cursor);
      return get(`/companies/${companyId}/jobs/${jobId}/applicants?${q.toString()}`);
    },
    [get],
  );

  const applicationDetail = useCallback(
    (applicationId: string): Promise<ApiApplicationDetail> => get(`/applications/${applicationId}`),
    [get],
  );
  const setApplicationStatus = useCallback(
    (applicationId: string, to: string): Promise<unknown> => patch(`/applications/${applicationId}/status`, { to }),
    [patch],
  );
  const companyInterviews = useCallback(
    (companyId: string, tab: InterviewTab, cursor?: string): Promise<{ items: ApiInterview[]; nextCursor?: string }> => {
      const q = new URLSearchParams({ tab });
      if (cursor) q.set('cursor', cursor);
      return get(`/companies/${companyId}/interviews?${q.toString()}`);
    },
    [get],
  );
  const scheduleInterview = useCallback(
    (applicationId: string, body: ScheduleInterviewBody): Promise<unknown> => post(`/applications/${applicationId}/interviews`, body),
    [post],
  );

  const setJobStatus = useCallback(
    (companyId: string, jobId: string, to: JobStatus): Promise<unknown> =>
      post(`/companies/${companyId}/jobs/${jobId}/status`, { to }),
    [post],
  );

  const removeJob = useCallback(
    (companyId: string, jobId: string): Promise<unknown> => del(`/companies/${companyId}/jobs/${jobId}`),
    [del],
  );

  return useMemo(
    () => ({ jobPanel, jobSummary, applicants, applicationDetail, setApplicationStatus, companyInterviews, scheduleInterview, setJobStatus, removeJob }),
    [jobPanel, jobSummary, applicants, applicationDetail, setApplicationStatus, companyInterviews, scheduleInterview, setJobStatus, removeJob],
  );
}
