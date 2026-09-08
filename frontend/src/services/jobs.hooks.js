import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import {
  listJobs,
  listSavedJobs,
  listAppliedJobs,
  getJob,
  saveJob,
  applyToJob,
  hideJob,
  reportJob,
  getJobPreferences,
  putJobPreferences,
  getJobResume,
  putJobResume,
  mapJobCard,
  mapJobDetail,
} from './jobs.js'

export const jobKeys = {
  all: ['jobs'],
  feed: () => ['jobs', 'feed'],
  saved: () => ['jobs', 'saved'],
  applied: () => ['jobs', 'applied'],
  detail: (id) => ['jobs', 'detail', id],
  preferences: () => ['jobs', 'preferences'],
}

function useJobListQuery(key, fetchPage) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => fetchPage(client, pageParam),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({
      jobs: data.pages.flatMap((p) => (p.items ?? []).map(mapJobCard)),
      recommendations: (data.pages[0]?.recommendations ?? []).map(mapJobCard),
      viewer: data.pages[0]?.viewer ?? null,
    }),
  })
}

/** Personalised job feed (`GET /jobs`). Suspense, infinite. */
export function useJobFeed() {
  return useJobListQuery(jobKeys.feed(), listJobs)
}

/** Saved jobs (`GET /jobs/saved`). Suspense, infinite. */
export function useSavedJobs() {
  return useJobListQuery(jobKeys.saved(), listSavedJobs)
}

/** Applied jobs (`GET /jobs/applied`). Suspense, infinite. */
export function useAppliedJobs() {
  return useJobListQuery(jobKeys.applied(), listAppliedJobs)
}

/** One job's full detail. Suspense. */
export function useJob(id) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: jobKeys.detail(id),
    queryFn: () => getJob(client, id),
    select: mapJobDetail,
  })
}

/** The viewer's job preferences (`GET /jobs/preferences`). Suspense. */
export function useJobPreferences() {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: jobKeys.preferences(),
    queryFn: () => getJobPreferences(client),
    select: (res) => ({
      preferencesSet: res.preferencesSet ?? false,
      preferences: res.preferences ?? null,
    }),
  })
}

/** Save the job-preferences form. */
export function useSaveJobPreferences() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => putJobPreferences(client, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: jobKeys.all }),
  })
}

/** The viewer's résumé state (`GET /jobs/resume`). Non-suspense. */
export function useResume() {
  const client = useApi()
  return useQuery({
    queryKey: [...jobKeys.all, 'resume'],
    queryFn: () => getJobResume(client),
  })
}

/** Attach an uploaded résumé (`PUT /jobs/resume { resumeMediaId }`). */
export function useSaveResume() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (resumeMediaId) => putJobResume(client, resumeMediaId),
    onSuccess: () => qc.invalidateQueries({ queryKey: jobKeys.all }),
  })
}

/**
 * Save / apply / hide / report for one job, with optimistic patch of that
 * job's detail cache and invalidation of every job list on settle.
 */
export function useJobActions(id) {
  const client = useApi()
  const qc = useQueryClient()
  const key = jobKeys.detail(id)
  const invalidateLists = () => {
    qc.invalidateQueries({ queryKey: jobKeys.feed() })
    qc.invalidateQueries({ queryKey: jobKeys.saved() })
    qc.invalidateQueries({ queryKey: jobKeys.applied() })
  }

  return {
    toggleSave: useMutation({
      mutationFn: () => saveJob(client, id),
      onMutate: async () => {
        await qc.cancelQueries({ queryKey: key })
        const prev = qc.getQueryData(key)
        qc.setQueryData(key, (old) => (old ? { ...old, isSaved: !old.isSaved } : old))
        return { prev }
      },
      onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
      onSettled: () => {
        qc.invalidateQueries({ queryKey: key })
        invalidateLists()
      },
    }),
    apply: useMutation({
      mutationFn: (coverLetter) => applyToJob(client, id, coverLetter),
      onMutate: async () => {
        await qc.cancelQueries({ queryKey: key })
        const prev = qc.getQueryData(key)
        qc.setQueryData(key, (old) => (old ? { ...old, hasApplied: true } : old))
        return { prev }
      },
      onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
      onSettled: () => {
        qc.invalidateQueries({ queryKey: key })
        invalidateLists()
      },
    }),
    hide: useMutation({
      mutationFn: () => hideJob(client, id),
      onSuccess: invalidateLists,
    }),
    report: useMutation({
      mutationFn: (reason) => reportJob(client, id, reason),
    }),
  }
}

/**
 * List-level save toggle for any card in the feed / saved / applied lists.
 * `vars: { id }`.
 */
export function useToggleSaveJob() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id }) => saveJob(client, id),
    onSuccess: (_res, { id }) => {
      qc.invalidateQueries({ queryKey: jobKeys.feed() })
      qc.invalidateQueries({ queryKey: jobKeys.saved() })
      qc.invalidateQueries({ queryKey: jobKeys.detail(id) })
    },
  })
}
