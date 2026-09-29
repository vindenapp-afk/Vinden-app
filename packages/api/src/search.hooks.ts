import { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import { search, recentSearches, clearRecentSearches, mapPerson, mapCommunityResult, mapPostResult, mapEventResult } from './search'

export const searchKeys = {
  all: ['search'],
  query: (q: string, type: string) => ['search', 'query', q, type],
  recent: () => ['search', 'recent'],
}

/** Debounce a fast-changing value. */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

function normalise(res: any, type: string) {
  if (!res) return { posts: [], people: [], communities: [], events: [] }
  if (res.type === 'all') {
    return {
      posts: (res.posts ?? []).map(mapPostResult),
      people: (res.people ?? []).map(mapPerson),
      communities: (res.communities ?? []).map(mapCommunityResult),
      events: (res.events ?? []).map(mapEventResult),
    }
  }
  const rows = res.results ?? []
  const mapper =
    type === 'people' ? mapPerson : type === 'communities' ? mapCommunityResult : type === 'events' ? mapEventResult : mapPostResult
  const key = type === 'people' ? 'people' : type === 'communities' ? 'communities' : type === 'events' ? 'events' : 'posts'
  return { posts: [], people: [], communities: [], events: [], [key]: rows.map(mapper) }
}

/**
 * Runs a search once `query` is non-empty (debounced by the caller). Non-suspense
 * so the screen keeps its input mounted while results load.
 */
export function useSearchResults(query: string, type = 'all') {
  const client = useApi()
  const q = query.trim()
  return useQuery({
    queryKey: searchKeys.query(q, type),
    queryFn: () => search(client, q, type),
    enabled: q.length > 0,
    select: (res: any) => normalise(res, type),
  })
}

/** The viewer's last searches (`GET /search/recent`). */
export function useRecentSearches() {
  const client = useApi()
  return useQuery({
    queryKey: searchKeys.recent(),
    queryFn: () => recentSearches(client),
    select: (res: any) => (res.recent ?? []).map((r: any) => r.query).filter(Boolean),
  })
}

/** Clear the viewer's recent-search history. */
export function useClearRecentSearches() {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => clearRecentSearches(client),
    onSuccess: () => qc.invalidateQueries({ queryKey: searchKeys.recent() }),
  })
}
