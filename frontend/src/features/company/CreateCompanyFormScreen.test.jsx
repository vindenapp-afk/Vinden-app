import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'

const createMutate = vi.fn()
vi.mock('../../services/company.hooks.js', () => ({
  useCreateCompany: () => ({ mutate: createMutate, isPending: false }),
}))
const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
}))

const { default: CreateCompanyFormScreen } = await import('./CreateCompanyFormScreen.jsx')

beforeEach(() => {
  createMutate.mockReset()
  navigate.mockReset()
})

describe('CreateCompanyFormScreen', () => {
  it('disables Create until a name is entered', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CreateCompanyFormScreen />, { route: '/company/new/form' })
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled()
    await user.type(screen.getByLabelText('Company name'), 'Terra Solutions')
    expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled()
  })

  it('submits the trimmed name to the create mutation', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CreateCompanyFormScreen />, { route: '/company/new/form' })
    await user.type(screen.getByLabelText('Company name'), '  Terra Solutions  ')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(createMutate).toHaveBeenCalledTimes(1)
    expect(createMutate.mock.calls[0][0]).toMatchObject({ name: 'Terra Solutions' })
  })
})
