import { Theme } from '@radix-ui/themes'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// Every screen in this app assumes it's rendered inside Radix's <Theme> (for
// CSS variables like var(--accent-9)) and inside a Router (screens call
// useNavigate/useParams). This wraps both so individual test files don't
// have to repeat that boilerplate around every render() call.
export function renderWithProviders(ui, { route = '/', ...options } = {}) {
  function Wrapper({ children }) {
    return (
      <MemoryRouter initialEntries={[route]}>
        <Theme>{children}</Theme>
      </MemoryRouter>
    )
  }
  return render(ui, { wrapper: Wrapper, ...options })
}

export * from '@testing-library/react'
