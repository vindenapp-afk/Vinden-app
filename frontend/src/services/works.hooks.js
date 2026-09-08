import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import {
  workFeed,
  getWork,
  listWorkVouches,
  vouchWork,
  unvouchWork,
  toggleSaveWork,
  myWorkAnalytics,
  mapWorkCard,
  mapWorkDetail,
} from './works.js'

export const workKeys = {
  all: ['works'],
  feed: (scope, sort) => ['works', 'feed', scope ?? 'discover', sort ?? 'recommended'],
  detail: (id) => ['works', 'detail', id],
  vouches: (id) => ['works', id, 'vouches'],
  analytics: () => ['works', 'me', 'analytics'],
}

/** Ranked work feed. `params: { scope, sort }`. Suspense, infinite. */
export function useWorkFeed({ scope = 'discover', sort = 'recommended' } = {}) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: workKeys.feed(scope, sort),
    queryFn: ({ pageParam }) => workFeed(client, { scope, sort, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({
      works: data.pages.flatMap((p) => (p.items ?? []).map(mapWorkCard)),
      fallback: data.pages[0]?.fallback ?? false,
      isEmpty: data.pages[0]?.isEmpty ?? data.pages.every((p) => (p.items ?? []).length === 0),
    }),
  })
}

/** One work's full detail (`GET /portfolios/:id`). Suspense. */
export function useWork(id) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: workKeys.detail(id),
    queryFn: () => getWork(client, id),
    select: mapWorkDetail,
  })
}

/** Vouchers on a work (`GET /works/:id/vouches`). Suspense, infinite. */
export function useWorkVouches(id) {
  const client = useApi()
  return useSuspenseInfiniteQuery({
    queryKey: workKeys.vouches(id),
    queryFn: ({ pageParam }) => listWorkVouches(client, id, { cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    select: (data) => ({ vouches: data.pages.flatMap((p) => p.items ?? []) }),
  })
}

/** Aggregate creator analytics (`GET /me/work-analytics`). Suspense. */
export function useMyWorkAnalytics() {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: workKeys.analytics(),
    queryFn: () => myWorkAnalytics(client),
  })
}

/**
 * Vouch / withdraw-vouch / save for one work, with an optimistic patch of that
 * work's detail cache and invalidation of the vouch list + feeds on settle.
 */
export function useWorkActions(id) {
  const client = useApi()
  const qc = useQueryClient()
  const key = workKeys.detail(id)
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key })
    qc.invalidateQueries({ queryKey: workKeys.vouches(id) })
    qc.invalidateQueries({ queryKey: ['works', 'feed'] })
  }

  return {
    vouch: useMutation({
      mutationFn: ({ skill, note }) => vouchWork(client, id, skill, note),
      onMutate: async ({ skill }) => {
        await qc.cancelQueries({ queryKey: key })
        const prev = qc.getQueryData(key)
        qc.setQueryData(key, (old) =>
          old && !old.myVouchedSkills?.includes(skill)
            ? { ...old, vouchCount: (old.vouchCount ?? 0) + 1 }
            : old,
        )
        return { prev }
      },
      onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
      onSettled: refresh,
    }),
    unvouch: useMutation({
      mutationFn: (skill) => unvouchWork(client, id, skill),
      onSettled: refresh,
    }),
    toggleSave: useMutation({
      mutationFn: () => toggleSaveWork(client, id),
      onMutate: async () => {
        await qc.cancelQueries({ queryKey: key })
        const prev = qc.getQueryData(key)
        qc.setQueryData(key, (old) => (old ? { ...old, isSaved: !old.isSaved } : old))
        return { prev }
      },
      onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
      onSettled: () => qc.invalidateQueries({ queryKey: key }),
    }),
  }
}
