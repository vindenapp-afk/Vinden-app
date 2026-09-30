import { Slot } from 'expo-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HatchProvider } from '@hatch/ui'
import { AuthProvider } from '../src/state/AuthProvider'
import { ApiProvider } from '../src/state/ApiProvider'
import { SocketProvider } from '../src/realtime/SocketProvider'
import { ApiError } from '../src/services/ApiError'
import { AuthGate } from '../src/components/AuthGate'
import { PushRegistration } from '../src/state/PushRegistration'

// Expo Router's ErrorBoundary: a render error in any screen shows a message
// with a "Try again" button instead of the red crash screen / a blank app.
export { ErrorBoundary } from 'expo-router'

// One QueryClient for the app's lifetime — created outside the component so
// Fast Refresh during dev doesn't spin up a new cache (and lose it) on every edit.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && (error.isUnauthorized || error.isRateLimited)) return false
        return failureCount < 2
      },
    },
  },
})

export default function RootLayout() {
  return (
    <HatchProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ApiProvider>
            <SocketProvider>
              <AuthGate />
              <PushRegistration />
              <Slot />
            </SocketProvider>
          </ApiProvider>
        </AuthProvider>
      </QueryClientProvider>
    </HatchProvider>
  )
}
