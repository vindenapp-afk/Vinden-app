import { Theme } from '@radix-ui/themes'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { INITIAL_POSTED_JOBS } from '../../data/companyDashboardData.js'
import JobDashboardScreen from './JobDashboardScreen.jsx'

const COMPANY_ID = 'netskope'

// Reads :id from the route like the other employer-dashboard screens, and
// "View Job" / "Post a new job" navigate to real sibling routes — stub
// those destinations with a marker so navigation can be asserted the same
// way a click is: by what ends up on screen.
function renderDashboard(jobs, setJobs) {
  return render(
    <MemoryRouter initialEntries={[`/company/${COMPANY_ID}/dashboard`]}>
      <Theme>
        <Routes>
          <Route path="/company/:id/dashboard" element={<JobDashboardScreen jobs={jobs} setJobs={setJobs} />} />
          <Route path="/company/:id/dashboard/new-job" element={<div>New Job Screen</div>} />
          <Route path="/company/:id/dashboard/jobs/:jobId" element={<div>Job View Screen</div>} />
        </Routes>
      </Theme>
    </MemoryRouter>,
  )
}

describe('JobDashboardScreen', () => {
  it('shows all five seeded jobs under the "All Jobs" tab', () => {
    renderDashboard(INITIAL_POSTED_JOBS, vi.fn())
    expect(screen.getAllByText('Growth Marketing Manager')).toHaveLength(5)
  })

  it('filters to only draft-status jobs under "In Draft" (including the "paused" one, which is also status: draft)', async () => {
    const user = userEvent.setup()
    renderDashboard(INITIAL_POSTED_JOBS, vi.fn())

    await user.click(screen.getByText('In Draft'))

    expect(screen.getAllByText('Growth Marketing Manager')).toHaveLength(2)
    expect(screen.getByText('IN DRAFT')).toBeInTheDocument()
    expect(screen.getByText('HIRING PAUSED TEMPORARILY')).toBeInTheDocument()
  })

  it('filters to the single closed job under "Closed"', async () => {
    const user = userEvent.setup()
    renderDashboard(INITIAL_POSTED_JOBS, vi.fn())

    await user.click(screen.getByText('Closed'))

    expect(screen.getAllByText('Growth Marketing Manager')).toHaveLength(1)
    expect(screen.getByText('CANDIDATE SCREENING HAS STARTED')).toBeInTheDocument()
  })

  it('shows an empty message for a tab with no matching jobs', async () => {
    const user = userEvent.setup()
    // Every seeded job is active or draft — none are "closed" once we drop
    // the one closed job, giving Closed a genuinely empty tab to check.
    const jobsWithoutClosed = INITIAL_POSTED_JOBS.filter((j) => j.status !== 'closed')
    renderDashboard(jobsWithoutClosed, vi.fn())

    await user.click(screen.getByText('Closed'))

    expect(screen.getByText('No jobs in this tab yet.')).toBeInTheDocument()
  })

  it('deleting a draft job removes only that job from the list', async () => {
    const user = userEvent.setup()
    let jobs = INITIAL_POSTED_JOBS
    const setJobs = vi.fn((updater) => {
      jobs = updater(jobs)
    })
    renderDashboard(jobs, setJobs)

    await user.click(screen.getByText('In Draft'))
    const [deleteButton] = screen.getAllByRole('button', { name: 'Delete' })
    await user.click(deleteButton)

    expect(jobs.map((j) => j.id)).toEqual([
      'netskope-growth-marketing-manager-1',
      'netskope-growth-marketing-manager-2',
      'netskope-growth-marketing-manager-paused',
      'netskope-growth-marketing-manager-closed',
    ])
  })

  it('"View Job" on an active job navigates to the Job View screen', async () => {
    const user = userEvent.setup()
    renderDashboard(INITIAL_POSTED_JOBS, vi.fn())

    const [firstViewJob] = screen.getAllByRole('button', { name: 'View Job' })
    await user.click(firstViewJob)

    expect(await screen.findByText('Job View Screen')).toBeInTheDocument()
  })

  it('the header "+" button navigates to New Job', async () => {
    const user = userEvent.setup()
    renderDashboard(INITIAL_POSTED_JOBS, vi.fn())

    await user.click(screen.getByLabelText('Post a new job'))

    expect(await screen.findByText('New Job Screen')).toBeInTheDocument()
  })
})
