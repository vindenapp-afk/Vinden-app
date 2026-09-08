import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from '../state/ApiProvider.jsx'
import { requestVerification, getVerification } from './verification.js'
import { workKeys } from './works.hooks.js'

export const verificationKeys = {
  report: (postId) => ['verification', postId],
}

/** The verification report for a work. Non-suspense (a work may have none). */
export function useVerification(postId, enabled = true) {
  const client = useApi()
  return useQuery({
    queryKey: verificationKeys.report(postId),
    queryFn: () => getVerification(client, postId),
    enabled: enabled && !!postId,
    retry: false,
  })
}

/** Trigger a verification run for an own work. */
export function useRequestVerification(postId) {
  const client = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => requestVerification(client, postId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: verificationKeys.report(postId) })
      qc.invalidateQueries({ queryKey: workKeys.detail(postId) })
    },
  })
}
