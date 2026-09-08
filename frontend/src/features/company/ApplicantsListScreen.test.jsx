import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'

const applicantsData = vi.fn()
vi.mock('../../services/recruiting.hooks.js', () => ({
  useApplicants: () => ({ data: applicantsData(), hasNextPage: false, fetchNextPage: vi.fn(), isFetchingNextPage: false }),
}))
const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
  useParams: () => ({ id: 'co-1', jobId: 'job-1' }),
}))

const { default: ApplicantsListScreen } = await import('./ApplicantsListScreen.jsx')

const ROW = (id, name, status = 'applied') => ({
  applicationId: id,
  status,
  appliedAt: new Date().toISOString(),
  applicant: { userId: `u-${id}`, name, avatarUrl: null, headline: 'Engineer', currentRole: 'Engineer' },
})

beforeEach(() => {
  applicantsData.mockReturnValue({ applicants: [ROW('a1', 'Ada Lovelace'), ROW('a2', 'Linus Torvalds')] })
  navigate.mockReset()
})

describe('ApplicantsListScreen', () => {
  it('lists applicants from the hook', () => {
    renderWithProviders(<ApplicantsListScreen />, { route: '/company/co-1/dashboard/jobs/job-1/applicants' })
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('Linus Torvalds')).toBeInTheDocument()
  })

  it('search filters by name', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ApplicantsListScreen />, { route: '/company/co-1/dashboard/jobs/job-1/applicants' })
    await user.type(screen.getByLabelText('Search applicants'), 'ada')
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.queryByText('Linus Torvalds')).not.toBeInTheDocument()
  })

  it('clicking a row navigates to the applicant detail route', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ApplicantsListScreen />, { route: '/company/co-1/dashboard/jobs/job-1/applicants' })
    await user.click(screen.getByText('Ada Lovelace'))
    expect(navigate).toHaveBeenCalledWith('/company/co-1/dashboard/jobs/job-1/applicants/a1')
  })
})
