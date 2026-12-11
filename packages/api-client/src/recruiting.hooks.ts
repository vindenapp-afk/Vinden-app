import { useSuspenseQuery, useSuspenseInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import {
  jobPanel, jobSummary, listApplicants, setJobStatus, deleteJob, companyInterviews,
  getApplication, setApplicationStatus, scheduleInterview, patchInterview,
  withApplicant,
} from './recruiting'

export const recruitingKeys = {
  panel: (companyId: string, tab?: string, window?: string) => ['company', companyId, 'panel', tab ?? 'all', window ?? 'all'],
  jobSummary: (companyId: string, jobId: string) => ['company', companyId, 'job', jobId, 'summary'],
  applicants: (companyId: string, jobId: string, status?: string) => ['company', companyId, 'job', jobId, 'applicants', status ?? 'all'],
  interviews: (companyId: string, tab?: string) => ['company', companyId, 'interviews', tab ?? 'upcoming'],
  application: (id: string) => ['application', id],
}

/** Recruiter job panel. Suspense, infinite. */
export function useJobPanel(companyId: string, tab = 'all', window = 'all') {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: recruitingKeys.panel(companyId, tab, window),
    queryFn: ({ pageParam }: { pageParam?: string }) => jobPanel(client, companyId, { tab, window, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({ jobs: data.pages.flatMap((p: any) => p.items ?? []) }),
  })
}

/** Job View — stats + applicant preview. Suspense. */
export function useJobSummary(companyId: string, jobId: string) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: recruitingKeys.jobSummary(companyId, jobId),
    queryFn: () => jobSummary(client, companyId, jobId),
    select: (data: any) => (data?.applicants ? { ...data, applicants: data.applicants.map(withApplicant) } : data),
  })
}

/** Applicants for a job. Suspense, infinite. */
export function useApplicants(companyId: string, jobId: string, status = 'all') {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: recruitingKeys.applicants(companyId, jobId, status),
    queryFn: ({ pageParam }: { pageParam?: string }) => listApplicants(client, companyId, jobId, { status, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({ applicants: data.pages.flatMap((p: any) => p.items ?? []).map(withApplicant) }),
  })
}

/** Company-wide interview schedule. Suspense, infinite. */
export function useCompanyInterviews(companyId: string, tab = 'upcoming') {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: recruitingKeys.interviews(companyId, tab),
    queryFn: ({ pageParam }: { pageParam?: string }) => companyInterviews(client, companyId, { tab, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({ interviews: data.pages.flatMap((p: any) => p.items ?? []) }),
  })
}

/** One application's recruiter detail (`GET /applications/:id`). Suspense. */
export function useApplication(applicationId: string) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: recruitingKeys.application(applicationId),
    queryFn: () => getApplication(client, applicationId),
  })
}

/** Job-panel actions: set status / delete. Invalidates the panel. */
export function useJobPanelActions(companyId: string) {
  const client = useApi()
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: ['company', companyId, 'panel'] })
  return {
    setStatus: useMutation({
      mutationFn: ({ jobId, to }: { jobId: string; to: string }) => setJobStatus(client, companyId, jobId, to),
      onSuccess: (_r, { jobId }) => {
        invalidate()
        qc.invalidateQueries({ queryKey: recruitingKeys.jobSummary(companyId, jobId) })
      },
    }),
    remove: useMutation({
      mutationFn: (jobId: string) => deleteJob(client, companyId, jobId),
      onSuccess: invalidate,
    }),
  }
}

/**
 * Pipeline move + interview scheduling for one application. Invalidates that
 * application and the parent job's applicant lists / summary.
 */
export function useApplicationActions(applicationId: string, { companyId, jobId }: { companyId?: string; jobId?: string } = {}) {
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
      mutationFn: (to: string) => setApplicationStatus(client, applicationId, to),
      onSuccess: refresh,
    }),
    schedule: useMutation({
      mutationFn: (body: Record<string, unknown>) => scheduleInterview(client, applicationId, body),
      onSuccess: refresh,
    }),
    patchInterview: useMutation({
      mutationFn: ({ interviewId, body }: { interviewId: string; body: Record<string, unknown> }) => patchInterview(client, interviewId, body),
      onSuccess: refresh,
    }),
  }
}
