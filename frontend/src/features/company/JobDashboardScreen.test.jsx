import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'

const panelData = vi.fn()
const setStatusMutate = vi.fn()
const removeMutate = vi.fn()
vi.mock('../../services/recruiting.hooks.js', () => ({
  useJobPanel: () => ({ data: panelData(), hasNextPage: false, fetchNextPage: vi.fn(), isFetchingNextPage: false }),
  useJobPanelActions: () => ({
    setStatus: { mutate: setStatusMutate, isPending: false },
    remove: { mutate: removeMutate, isPending: false },
  }),
}))
const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
  useParams: () => ({ id: 'co-1' }),
}))

const { default: JobDashboardScreen } = await import('./JobDashboardScreen.jsx')

const JOB = (over = {}) => ({
  jobId: 'job-1',
  roleTitle: 'Backend Engineer',
  status: 'active',
  urgency: 'none',
  applicantCount: 3,
  postedAt: new Date().toISOString(),
  createdAt: new Date().toISOString(),
  hiringContact: null,
  ...over,
})

beforeEach(() => {
  panelData.mockReturnValue({ jobs: [JOB()] })
  navigate.mockReset()
  setStatusMutate.mockReset()
  removeMutate.mockReset()
})

describe('JobDashboardScreen', () => {
  it('lists panel jobs from the hook', () => {
    renderWithProviders(<JobDashboardScreen />, { route: '/company/co-1/dashboard' })
    expect(screen.getByRole('heading', { name: 'Backend Engineer' })).toBeInTheDocument()
    expect(screen.getByText('3 applicants')).toBeInTheDocument()
  })

  it('the New button navigates to the new-job route', async () => {
    const user = userEvent.setup()
    renderWithProviders(<JobDashboardScreen />, { route: '/company/co-1/dashboard' })
    await user.click(screen.getByRole('button', { name: /New/ }))
    expect(navigate).toHaveBeenCalledWith('/company/co-1/dashboard/new-job')
  })

  it('shows an empty message when the panel has no jobs', () => {
    panelData.mockReturnValue({ jobs: [] })
    renderWithProviders(<JobDashboardScreen />, { route: '/company/co-1/dashboard' })
    expect(screen.getByText('No jobs in this view.')).toBeInTheDocument()
  })
})
