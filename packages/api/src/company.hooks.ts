import { useSuspenseQuery, useSuspenseInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import {
  listMyCompanies, createCompany, getCompany, followCompany,
  companyOverview, companyAbout, companyPeople, companyJobs, createCompanyJob,
  mapCompanyHeader, mapCompanyListItem, mapJobCard,
} from './company'

export const companyKeys = {
  all: ['company'],
  mine: () => ['company', 'mine'],
  header: (id: string) => ['company', 'header', id],
  overview: (id: string) => ['company', id, 'overview'],
  about: (id: string) => ['company', id, 'about'],
  people: (id: string) => ['company', id, 'people'],
  jobs: (id: string) => ['company', id, 'jobs'],
}

/** The viewer's companies (`GET /companies/mine`). Suspense. */
export function useMyCompanies() {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: companyKeys.mine(),
    queryFn: () => listMyCompanies(client),
    select: (res: any) => (res.items ?? []).map(mapCompanyListItem),
  })
}

/** One company's header (`GET /companies/:id`). Suspense. */
export function useCompany(id: string) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: companyKeys.header(id),
    queryFn: () => getCompany(client, id),
    select: mapCompanyHeader,
  })
}

/** Overview / About / People tab data. Suspense. `tab` ∈ 'overview'|'about'|'people'. */
export function useCompanyTab(id: string, tab: 'overview' | 'about' | 'people') {
  const client = useApi()
  const fetcher = tab === 'about' ? companyAbout : tab === 'people' ? companyPeople : companyOverview
  return useSuspenseQuery({
    queryKey: ['company', id, tab],
    queryFn: () => fetcher(client, id),
  })
}

/** Public jobs tab (`GET /companies/:id/jobs`). Suspense, infinite. */
export function useCompanyJobs(id: string) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: companyKeys.jobs(id),
    queryFn: ({ pageParam }: { pageParam?: string }) => companyJobs(client, id, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: any) => last?.nextCursor ?? undefined,
    select: (data) => ({ jobs: data.pages.flatMap((p: any) => (p.items ?? []).map(mapJobCard)) }),
  })
}

/** Create a company (`POST /companies`). Returns `{ id }`. */
export function useCreateCompany() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => createCompany(client, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: companyKeys.mine() }),
  })
}

/** Follow / unfollow, with optimistic header patch. */
export function useFollowCompany(id: string) {
  const client = useApi()
  const qc = useQueryClient()
  const key = companyKeys.header(id)
  return useMutation({
    mutationFn: (following?: boolean) => followCompany(client, id, following),
    onMutate: async (following?: boolean) => {
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData<any>(key)
      qc.setQueryData(key, (old: any) =>
        old
          ? {
              ...old,
              isFollowing: following ?? !old.isFollowing,
              followerCount: (old.followerCount ?? 0) + ((following ?? !old.isFollowing) ? 1 : -1),
            }
          : old,
      )
      return { prev }
    },
    onError: (_e: unknown, _v: boolean | undefined, ctx: any) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

/** Create a job under a company (`POST /companies/:id/jobs`). Returns `{ jobId }`. */
export function useCreateCompanyJob(companyId: string) {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => createCompanyJob(client, companyId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: companyKeys.jobs(companyId) })
      qc.invalidateQueries({ queryKey: ['company', companyId, 'panel'] })
    },
  })
}
