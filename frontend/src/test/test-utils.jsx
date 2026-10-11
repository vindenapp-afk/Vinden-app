import { Theme } from '@radix-ui/themes'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from '../state/AuthProvider.jsx'
import { ApiProvider } from '../state/ApiProvider.jsx'

// Every screen in this app assumes it's rendered inside Radix's <Theme> (for
// CSS variables like var(--accent-9)) and inside a Router (screens call
// useNavigate/useParams). Migrated screens also need React Query + the auth /
// api providers. This wraps all of them so individual test files don't have
// to repeat that boilerplate around every render() call.
//
// Pass `queryClient` to share one across a test, or override network calls
// with network fixtures (see docs/DEVELOPMENT.md). With no token in storage the AuthProvider sits
// in its 'anonymous' state and makes no requests.
export function renderWithProviders(ui, { route = '/', queryClient, ...options } = {}) {
  const client =
    queryClient ??
    new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })

  function Wrapper({ children }) {
    return (
      <QueryClientProvider client={client}>
        <AuthProvider>
          <ApiProvider>
            <MemoryRouter initialEntries={[route]}>
              <Theme>{children}</Theme>
            </MemoryRouter>
          </ApiProvider>
        </AuthProvider>
      </QueryClientProvider>
    )
  }
  return render(ui, { wrapper: Wrapper, ...options })
}

export * from '@testing-library/react'
