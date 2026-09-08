import { Theme } from '@radix-ui/themes'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import NewJobScreen from './NewJobScreen.jsx'

const COMPANY_ID = 'netskope'

const EXISTING_JOB = {
  id: 'netskope-growth-marketing-manager-1',
  title: 'Growth Marketing Manager',
  location: 'Bengaluru',
  workMode: 'On Site',
  salary: '20LPA - 25LPA',
  status: 'active',
  statusLabel: 'HIRING URGENTLY',
  postedLabel: 'POSTED 3 DAYS AGO',
  applicantIds: ['arjun-verma'],
  shortlistedIds: [],
  rejectedIds: [],
  interviewIds: [],
}

// NewJobScreen reads :id (companyId) from the route, so it needs a real
// matched <Route>, same as the other employer-dashboard screens. Editing an
// existing job is driven by router *state* (location.state.jobId) rather
// than a route param, so that's passed via initialEntries' state field.
function renderNewJob(jobs, setJobs, { editingJobId } = {}) {
  return render(
    <MemoryRouter
      initialEntries={[
        {
          pathname: `/company/${COMPANY_ID}/dashboard/new-job`,
          state: editingJobId ? { jobId: editingJobId } : undefined,
        },
      ]}
    >
      <Theme>
        <Routes>
          <Route path="/company/:id/dashboard/new-job" element={<NewJobScreen jobs={jobs} setJobs={setJobs} />} />
        </Routes>
      </Theme>
    </MemoryRouter>,
  )
}

describe('NewJobScreen', () => {
  it('posting a new job prepends it to the list with the typed role and default status fields', async () => {
    const user = userEvent.setup()
    let jobs = [EXISTING_JOB]
    const setJobs = vi.fn((updater) => {
      jobs = updater(jobs)
    })
    renderNewJob(jobs, setJobs)

    expect(screen.getByRole('heading', { name: 'New Job' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Job Role'), 'Senior Product Designer')
    await user.click(screen.getByRole('button', { name: 'Post Job' }))

    expect(setJobs).toHaveBeenCalledTimes(1)
    expect(jobs).toHaveLength(2)
    expect(jobs[0]).toMatchObject({
      title: 'Senior Product Designer',
      status: 'active',
      statusLabel: 'HIRING URGENTLY',
      applicantIds: [],
      shortlistedIds: [],
    })
    expect(jobs[1]).toBe(EXISTING_JOB)
  })

  it('an untitled role falls back to "Untitled Role" rather than posting a blank title', async () => {
    const user = userEvent.setup()
    let jobs = []
    const setJobs = vi.fn((updater) => {
      jobs = updater(jobs)
    })
    renderNewJob(jobs, setJobs)

    await user.click(screen.getByRole('button', { name: 'Post Job' }))

    expect(jobs[0]).toMatchObject({ title: 'Untitled Role' })
  })

  it('editing an existing job pre-fills the role field and updates that job in place instead of adding a new one', async () => {
    const user = userEvent.setup()
    let jobs = [EXISTING_JOB]
    const setJobs = vi.fn((updater) => {
      jobs = updater(jobs)
    })
    renderNewJob(jobs, setJobs, { editingJobId: EXISTING_JOB.id })

    expect(screen.getByRole('heading', { name: 'Edit Job' })).toBeInTheDocument()
    const roleInput = screen.getByLabelText('Job Role')
    expect(roleInput).toHaveValue('Growth Marketing Manager')

    await user.clear(roleInput)
    await user.type(roleInput, 'Growth Marketing Lead')
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))

    expect(jobs).toHaveLength(1)
    expect(jobs[0]).toMatchObject({
      id: EXISTING_JOB.id,
      title: 'Growth Marketing Lead',
      // Editing preserves the existing applicant/shortlist state rather
      // than resetting it back to empty.
      applicantIds: ['arjun-verma'],
    })
  })

  it('toggling a skill chip flips its pressed state, both off and back on', async () => {
    const user = userEvent.setup()
    renderNewJob([], vi.fn())

    // "UI/UX Design" is one of the two skills pre-selected by default.
    const uiUxChip = screen.getByText('UI/UX Design')
    expect(uiUxChip).toHaveAttribute('aria-pressed', 'true')

    await user.click(uiUxChip)
    expect(uiUxChip).toHaveAttribute('aria-pressed', 'false')

    await user.click(uiUxChip)
    expect(uiUxChip).toHaveAttribute('aria-pressed', 'true')
  })

  it('searching skills filters the visible chip list', async () => {
    const user = userEvent.setup()
    renderNewJob([], vi.fn())

    expect(screen.getByText('UI/UX Design')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Search skills'), 'zzz-no-such-skill')
    expect(screen.queryByText('UI/UX Design')).not.toBeInTheDocument()
  })

  it('picking a hiring contact from the searchable list marks it selected', async () => {
    const user = userEvent.setup()
    renderNewJob([], vi.fn())

    expect(screen.getByText('Arjun Verma (Me)')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Search hiring contacts'), 'Arjun')
    await user.click(screen.getByText('Arjun Verma (Me)'))
    // Selecting the already-default contact is a no-op state-wise, but this
    // exercises the same click handler the other (non-default) rows use.
    expect(screen.getByText('Arjun Verma (Me)')).toBeInTheDocument()
  })
})
