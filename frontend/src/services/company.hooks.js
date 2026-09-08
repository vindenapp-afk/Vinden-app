import {
  useSuspenseQuery,
  useSuspenseInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import {
  listMyCompanies,
  createCompany,
  getCompany,
  followCompany,
  companyOverview,
  companyAbout,
  companyPeople,
  companyJobs,
  createCompanyJob,
  mapCompanyHeader,
  mapCompanyListItem,
  mapJobCard,
} from './company.js'

export const companyKeys = {
  all: ['company'],
  mine: () => ['company', 'mine'],
  header: (id) => ['company', 'header', id],
  overview: (id) => ['company', id, 'overview'],
  about: (id) => ['company', id, 'about'],
  people: (id) => ['company', id, 'people'],
  jobs: (id) => ['company', id, 'jobs'],
}

/** The viewer's companies (`GET /companies/mine`). Suspense. */
export function useMyCompanies() {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: companyKeys.mine(),
    queryFn: () => listMyCompanies(client),
    select: (res) => (res.items ?? []).map(mapCompanyListItem),
  })
}

/** One company's header (`GET /companies/:id`). Suspense. */
export function useCompany(id) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: companyKeys.header(id),
    queryFn: () => getCompany(client, id),
    select: mapCompanyHeader,
  })
}

/** Overview / About / People tab data. Suspense. `tab` ∈ 'overview'|'about'|'people'. */
export function useCompanyTab(id, tab) {
  const client = useApi()
  const fetcher = tab === 'about' ? companyAbout : tab === 'people' ? companyPeople : companyOverview
  return useSuspenseQuery({
    queryKey: ['company', id, tab],
    queryFn: () => fetcher(client, id),
  })
}

/** Public jobs tab (`GET /companies/:id/jobs`). Suspense, infinite. */
export function useCompanyJobs(id) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: companyKeys.jobs(id),
    queryFn: ({ pageParam }) => companyJobs(client, id, pageParam),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({ jobs: data.pages.flatMap((p) => (p.items ?? []).map(mapJobCard)) }),
  })
}

/** Create a company (`POST /companies`). Returns `{ id }`. */
export function useCreateCompany() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => createCompany(client, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: companyKeys.mine() }),
  })
}

/** Follow / unfollow, with optimistic header patch. */
export function useFollowCompany(id) {
  const client = useApi()
  const qc = useQueryClient()
  const key = companyKeys.header(id)
  return useMutation({
    mutationFn: (following) => followCompany(client, id, following),
    onMutate: async (following) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData(key)
      qc.setQueryData(key, (old) =>
        old
          ? {
              ...old,
              viewer: { ...old.viewer, isFollowing: following ?? !old.viewer?.isFollowing },
              followerCount: (old.followerCount ?? 0) + ((following ?? !old.viewer?.isFollowing) ? 1 : -1),
            }
          : old,
      )
      return { prev }
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

/** Create a job under a company (`POST /companies/:id/jobs`). Returns `{ jobId }`. */
export function useCreateCompanyJob(companyId) {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => createCompanyJob(client, companyId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: companyKeys.jobs(companyId) })
      qc.invalidateQueries({ queryKey: ['company', companyId, 'panel'] })
    },
  })
}
