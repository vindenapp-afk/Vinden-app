import { useSuspenseQuery } from '@tanstack/react-query'
import { useApi } from './ApiProvider'
import { getSharedEvidence, mapEvidence } from './evidence'

/** The candidate's own copy of what an application shared. Suspense. */
export function useSharedEvidence(applicationId: string) {
  const client = useApi()
  return useSuspenseQuery({
    queryKey: ['jobs', 'applied', applicationId, 'evidence'],
    queryFn: () => getSharedEvidence(client, applicationId),
    select: mapEvidence,
  })
}
