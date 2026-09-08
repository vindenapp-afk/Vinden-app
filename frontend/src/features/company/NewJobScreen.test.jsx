import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'

const createMutate = vi.fn()
vi.mock('../../services/company.hooks.js', () => ({
  useCreateCompanyJob: () => ({ mutate: createMutate, isPending: false }),
}))
vi.mock('../../state/AuthProvider.jsx', async (importOriginal) => ({
  ...(await importOriginal()),
  useAuth: () => ({ user: { id: 'user-1' } }),
}))
const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
  useParams: () => ({ id: 'co-1' }),
}))

const { default: NewJobScreen } = await import('./NewJobScreen.jsx')

beforeEach(() => {
  createMutate.mockReset()
  navigate.mockReset()
})

describe('NewJobScreen', () => {
  it('requires a role title and at least one skill before Post is enabled', async () => {
    const user = userEvent.setup()
    renderWithProviders(<NewJobScreen />, { route: '/company/co-1/dashboard/new-job' })
    const post = screen.getByRole('button', { name: 'Post' })
    expect(post).toBeDisabled()
    await user.type(screen.getByLabelText('Role title'), 'Backend Engineer')
    expect(post).toBeDisabled()
    await user.type(screen.getByLabelText('Required skills'), 'go, postgres')
    expect(post).toBeEnabled()
  })

  it('posts with status active and the hiring contact from auth', async () => {
    const user = userEvent.setup()
    renderWithProviders(<NewJobScreen />, { route: '/company/co-1/dashboard/new-job' })
    await user.type(screen.getByLabelText('Role title'), 'Backend Engineer')
    await user.type(screen.getByLabelText('Required skills'), 'go')
    await user.click(screen.getByRole('button', { name: 'Post' }))
    expect(createMutate).toHaveBeenCalledTimes(1)
    expect(createMutate.mock.calls[0][0]).toMatchObject({
      roleTitle: 'Backend Engineer',
      skills: ['go'],
      hiringContactId: 'user-1',
      status: 'active',
    })
  })
})
