import { QueryClient } from '@tanstack/react-query'
import { ApiError } from '../services/ApiError.js'

/**
 * The app-wide TanStack Query client. Kept out of main.jsx so tests and any
 * future entry points share one definition.
 */
export function createQueryClient() {
  return new QueryClient({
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
