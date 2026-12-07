import { useQuery } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import { getAssessment } from './assessment'

/** The candidate's report for their work, or null when none exists yet (404). */
export function useAssessment(postId: string, enabled = true) {
  const client = useApi()
  return useQuery({
    queryKey: ['assessment', postId],
    queryFn: () => getAssessment(client, postId).catch((e: any) => (e?.status === 404 ? null : Promise.reject(e))),
    enabled,
  })
}
