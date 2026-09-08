import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'

// --- mock the jobs data layer -----------------------------------------
const jobData = vi.fn()
const applyMutate = vi.fn()
const saveMutate = vi.fn()
const reportMutate = vi.fn()

vi.mock('../../services/jobs.hooks.js', () => ({
  useJob: () => ({ data: jobData() }),
  useJobActions: () => ({
    toggleSave: { mutate: saveMutate, isPending: false },
    apply: { mutate: applyMutate, isPending: false },
    report: { mutate: reportMutate, isPending: false },
  }),
}))

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useParams: () => ({ id: 'job-1' }),
  useNavigate: () => vi.fn(),
}))

const { default: JobDetailScreen } = await import('./JobDetailScreen.jsx')

const JOB = (over = {}) => ({
  id: 'job-1',
  title: 'Senior Product Designer',
  company: { id: 'co-1', name: 'Acme', tagline: 'We build things', logo: '#333', sizeLabel: 'SaaS', tags: [] },
  workMode: 'Remote',
  employmentLabel: 'Full-time',
  location: 'Remote',
  salary: 'INR 30–45L/yr',
  postedLabel: 'Posted 2d ago',
  statusLabel: 'Actively hiring',
  statusColor: 'jade',
  isSaved: false,
  hasApplied: false,
  matchedSkills: [],
  verifiedSkills: [],
  matchScore: null,
  description: 'A great role.',
  visaSponsorship: 'Available',
  skills: ['figma'],
  hiringContact: null,
  ...over,
})

beforeEach(() => {
  jobData.mockReturnValue(JOB())
  applyMutate.mockClear()
  saveMutate.mockClear()
})

describe('JobDetailScreen', () => {
  it('renders the job detail from the hook', () => {
    renderWithProviders(<JobDetailScreen />, { route: '/jobs/job-1' })
    expect(screen.getAllByRole('heading', { name: 'Senior Product Designer' }).length).toBeGreaterThan(0)
    expect(screen.getByText('Acme')).toBeInTheDocument()
  })

  it('Apply calls the apply mutation', async () => {
    const user = userEvent.setup()
    renderWithProviders(<JobDetailScreen />, { route: '/jobs/job-1' })
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(applyMutate).toHaveBeenCalledTimes(1)
  })

  it('shows the Applied badge instead of the Apply button once applied', () => {
    jobData.mockReturnValue(JOB({ hasApplied: true }))
    renderWithProviders(<JobDetailScreen />, { route: '/jobs/job-1' })
    expect(screen.getByText('Applied')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument()
  })

  it('the bookmark button toggles save', async () => {
    const user = userEvent.setup()
    renderWithProviders(<JobDetailScreen />, { route: '/jobs/job-1' })
    await user.click(screen.getAllByRole('button', { name: 'Save' })[0])
    expect(saveMutate).toHaveBeenCalled()
  })
})
