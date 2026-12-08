import { useQuery } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import { getAssessment } from './assessment'

/**
 * The candidate's report for their work, or null when none exists yet (404).
 * Pass `waiting` when a report is expected (the interview ended): it then
 * polls every 5s until the report appears.
 */
export function useAssessment(postId: string, enabled = true, waiting = false) {
  const client = useApi()
  return useQuery({
    queryKey: ['assessment', postId],
    queryFn: () => getAssessment(client, postId).catch((e: any) => (e?.status === 404 ? null : Promise.reject(e))),
    enabled,
    refetchInterval: (query) => (waiting && query.state.data === null ? 5000 : false),
  })
}
