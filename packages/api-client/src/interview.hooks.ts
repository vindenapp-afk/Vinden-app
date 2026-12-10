import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import { answerInterview, getInterview, startInterview } from './interview'

export const interviewKeys = { session: (postId: string) => ['interview', postId] }

/**
 * The session, or null when none was started yet (404). Polls every 3s while
 * the session is open but has no question to show (the next one is being
 * prepared, or another tab is opening it).
 */
export function useInterview(postId: string, enabled = true) {
  const client = useApi()
  return useQuery({
    queryKey: interviewKeys.session(postId),
    queryFn: () => getInterview(client, postId).catch((e: any) => (e?.status === 404 ? null : Promise.reject(e))),
    enabled,
    refetchInterval: (query) => {
      const s: any = query.state.data
      return s?.status === 'in_progress' && !s.current ? 3000 : false
    },
  })
}

export function useInterviewActions(postId: string) {
  const client = useApi()
  const qc = useQueryClient()
  const set = (data: unknown) => qc.setQueryData(interviewKeys.session(postId), data)
  return {
    start: useMutation({ mutationFn: (roleFamily: string) => startInterview(client, postId, roleFamily), onSuccess: set }),
    answer: useMutation({
      mutationFn: ({ idx, answer }: { idx: number; answer: string }) => answerInterview(client, postId, idx, answer),
      onSuccess: set,
    }),
  }
}
