import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'

const appData = vi.fn()
const setStatusMutate = vi.fn()
vi.mock('../../services/recruiting.hooks.js', () => ({
  useApplication: () => ({ data: appData() }),
  useApplicationActions: () => ({
    setStatus: { mutate: setStatusMutate, isPending: false },
    schedule: { mutate: vi.fn(), isPending: false },
    patchInterview: { mutate: vi.fn(), isPending: false },
  }),
}))
const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
  useParams: () => ({ id: 'co-1', jobId: 'job-1', applicationId: 'app-1' }),
}))

const { default: ApplicantDetailScreen } = await import('./ApplicantDetailScreen.jsx')

const APP = (over = {}) => ({
  applicationId: 'app-1',
  status: 'applied',
  appliedAt: new Date().toISOString(),
  job: { jobId: 'job-1', roleTitle: 'Backend Engineer', companyId: 'co-1' },
  profile: { name: 'Ada Lovelace', headline: 'Engineer', location: 'London', skills: ['go'], experiences: [], educations: [], portfolios: [] },
  interviews: [],
  ...over,
})

beforeEach(() => {
  appData.mockReturnValue(APP())
  setStatusMutate.mockReset()
  navigate.mockReset()
})

describe('ApplicantDetailScreen', () => {
  it('shows the candidate profile and pipeline action buttons', () => {
    renderWithProviders(<ApplicantDetailScreen />, { route: '/company/co-1/dashboard/jobs/job-1/applicants/app-1' })
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Shortlist' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument()
  })

  it('the current status action is disabled', () => {
    appData.mockReturnValue(APP({ status: 'shortlisted' }))
    renderWithProviders(<ApplicantDetailScreen />, { route: '/company/co-1/dashboard/jobs/job-1/applicants/app-1' })
    expect(screen.getByRole('button', { name: 'Shortlist' })).toBeDisabled()
  })

  it('clicking Reject calls setStatus with "rejected"', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ApplicantDetailScreen />, { route: '/company/co-1/dashboard/jobs/job-1/applicants/app-1' })
    await user.click(screen.getByRole('button', { name: 'Reject' }))
    expect(setStatusMutate).toHaveBeenCalledWith('rejected')
  })

  it('Schedule interview navigates to the schedule route', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ApplicantDetailScreen />, { route: '/company/co-1/dashboard/jobs/job-1/applicants/app-1' })
    await user.click(screen.getByRole('button', { name: 'Schedule interview' }))
    expect(navigate).toHaveBeenCalledWith('/company/co-1/dashboard/jobs/job-1/interviews/schedule/app-1')
  })
})
