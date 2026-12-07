import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import { answerInterview, getInterview, startInterview } from './interview'

export const interviewKeys = { session: (postId: string) => ['interview', postId] }

/** The session, or null when none was started yet (404). */
export function useInterview(postId: string, enabled = true) {
  const client = useApi()
  return useQuery({
    queryKey: interviewKeys.session(postId),
    queryFn: () => getInterview(client, postId).catch((e: any) => (e?.status === 404 ? null : Promise.reject(e))),
    enabled,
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
