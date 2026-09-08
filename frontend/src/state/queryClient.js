import { QueryClient, QueryCache, MutationCache } from '@tanstack/react-query'
import { ApiError } from '../services/ApiError.js'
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
        retry: (failureCount, error) => {
          // Never retry auth failures or rate limits; the backend rate-limits
          // per user, so a retry storm just digs the hole deeper.
          if (error instanceof ApiError && (error.isUnauthorized || error.isRateLimited)) return false
          return failureCount < 2
        },
      },
    },
  })
}
