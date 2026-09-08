import {
  useSuspenseQuery,
  useSuspenseInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import {
  jobPanel,
  jobSummary,
  listApplicants,
  setJobStatus,
  deleteJob,
  companyInterviews,
  getApplication,
  setApplicationStatus,
  scheduleInterview,
  patchInterview,
} from './recruiting.js'

export const recruitingKeys = {
  panel: (companyId, tab, window) => ['company', companyId, 'panel', tab ?? 'all', window ?? 'all'],
  jobSummary: (companyId, jobId) => ['company', companyId, 'job', jobId, 'summary'],
  applicants: (companyId, jobId, status) => ['company', companyId, 'job', jobId, 'applicants', status ?? 'all'],
  interviews: (companyId, tab) => ['company', companyId, 'interviews', tab ?? 'upcoming'],
  application: (id) => ['application', id],
}

/** Recruiter job panel. Suspense, infinite. */
export function useJobPanel(companyId, tab = 'all', window = 'all') {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: recruitingKeys.panel(companyId, tab, window),
    queryFn: ({ pageParam }) => jobPanel(client, companyId, { tab, window, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({ jobs: data.pages.flatMap((p) => p.items ?? []) }),
  })
}

/** Job View — stats + applicant preview. Suspense. */
export function useJobSummary(companyId, jobId) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: recruitingKeys.jobSummary(companyId, jobId),
    queryFn: () => jobSummary(client, companyId, jobId),
  })
}

/** Applicants for a job. Suspense, infinite. */
export function useApplicants(companyId, jobId, status = 'all') {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: recruitingKeys.applicants(companyId, jobId, status),
    queryFn: ({ pageParam }) => listApplicants(client, companyId, jobId, { status, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({ applicants: data.pages.flatMap((p) => p.items ?? []) }),
  })
}

/** Company-wide interview schedule. Suspense, infinite. */
export function useCompanyInterviews(companyId, tab = 'upcoming') {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: recruitingKeys.interviews(companyId, tab),
    queryFn: ({ pageParam }) => companyInterviews(client, companyId, { tab, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({ interviews: data.pages.flatMap((p) => p.items ?? []) }),
  })
}

/** One application's recruiter detail (`GET /applications/:id`). Suspense. */
export function useApplication(applicationId) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: recruitingKeys.application(applicationId),
    queryFn: () => getApplication(client, applicationId),
  })
}

/** Job-panel actions: set status / delete. Invalidates the panel. */
export function useJobPanelActions(companyId) {
  const client = useApi()
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: ['company', companyId, 'panel'] })
  return {
    setStatus: useMutation({
      mutationFn: ({ jobId, to }) => setJobStatus(client, companyId, jobId, to),
      onSuccess: (_r, { jobId }) => {
        invalidate()
        qc.invalidateQueries({ queryKey: recruitingKeys.jobSummary(companyId, jobId) })
      },
    }),
    remove: useMutation({
      mutationFn: (jobId) => deleteJob(client, companyId, jobId),
      onSuccess: invalidate,
    }),
  }
}

/**
 * Pipeline move + interview scheduling for one application. Invalidates that
 * application and the parent job's applicant lists / summary.
 */
export function useApplicationActions(applicationId, { companyId, jobId } = {}) {
  const client = useApi()
  const qc = useQueryClient()
  const refresh = () => {
    qc.invalidateQueries({ queryKey: recruitingKeys.application(applicationId) })
    if (companyId && jobId) {
      qc.invalidateQueries({ queryKey: ['company', companyId, 'job', jobId] })
    }
    if (companyId) qc.invalidateQueries({ queryKey: ['company', companyId, 'interviews'] })
  }
  return {
    setStatus: useMutation({
      mutationFn: (to) => setApplicationStatus(client, applicationId, to),
      onSuccess: refresh,
    }),
    schedule: useMutation({
      mutationFn: (body) => scheduleInterview(client, applicationId, body),
      onSuccess: refresh,
    }),
    patchInterview: useMutation({
      mutationFn: ({ interviewId, body }) => patchInterview(client, interviewId, body),
      onSuccess: refresh,
    }),
  }
}
