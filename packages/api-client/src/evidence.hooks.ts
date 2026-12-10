import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import { getApplyPreview, getSharedEvidence, mapEvidence } from './evidence'

/** Preview of the package an application would share; fetched when `enabled`. */
export function useApplyPreview(enabled: boolean) {
  const client = useApi()
  return useQuery({
    queryKey: ['jobs', 'apply-preview'],
    queryFn: () => getApplyPreview(client) as Promise<any>,
    enabled,
    staleTime: 0,
    select: (d: any) => ({ hasResume: !!d?.hasResume, evidence: mapEvidence(d) }),
  })
}

/** The candidate's own copy of what an application shared. Suspense. */
export function useSharedEvidence(applicationId: string) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: ['jobs', 'applied', applicationId, 'evidence'],
    queryFn: () => getSharedEvidence(client, applicationId),
    select: mapEvidence,
  })
}
