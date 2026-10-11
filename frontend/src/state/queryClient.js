import { QueryClient, QueryCache, MutationCache } from '@tanstack/react-query'
import { ApiError, shouldRetryQuery } from '../services/ApiError.js'
import { emitGlobalToast } from './ToastProvider.jsx'

/**
 * The app-wide TanStack Query client. Kept out of main.jsx so tests and any
 * future entry points share one definition.
 *
 * Cross-cutting errors surface as a global toast: a 429 from any query or
 * mutation shows one "slow down" nudge (deduped) instead of failing silently
 * or each call site re-implementing it.
 */
function handleApiError(error) {
  if (error instanceof ApiError && error.isRateLimited) {
    emitGlobalToast('You’re going a bit fast — give it a few seconds and try again.', {
      tone: 'neutral',
    })
  }
}

export function createQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: handleApiError }),
    mutationCache: new MutationCache({ onError: handleApiError }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // See shouldRetryQuery: definitive 4xx answers (and 401/429) are never retried.
        retry: shouldRetryQuery,
      },
    },
  })
}
