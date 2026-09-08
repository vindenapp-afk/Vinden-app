import { Theme } from '@radix-ui/themes'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { INITIAL_POSTED_JOBS } from '../../data/companyDashboardData.js'
import ApplicantDetailScreen from './ApplicantDetailScreen.jsx'

const COMPANY_ID = 'netskope'
const JOB = INITIAL_POSTED_JOBS[0] // shortlistedIds: ['priya-sharma'], rejectedIds: []
const CANDIDATE_ID = 'kiran-kumar' // not yet shortlisted or rejected

// Reads :id/:jobId/:candidateId from the route, so it needs a real matched
// <Route> like the other employer-dashboard screens. "Schedule Interview"
// navigates to a real sibling route, stubbed with a marker.
function renderDetail(jobs, setJobs, candidateId = CANDIDATE_ID) {
  return render(
    <MemoryRouter initialEntries={[`/company/${COMPANY_ID}/dashboard/jobs/${JOB.id}/applicants/${candidateId}`]}>
      <Theme>
        <Routes>
          <Route
            path="/company/:id/dashboard/jobs/:jobId/applicants/:candidateId"
            element={<ApplicantDetailScreen jobs={jobs} setJobs={setJobs} />}
          />
          <Route path="/company/:id/dashboard/jobs/:jobId/interviews/schedule/:candidateId" element={<div>Schedule Interview Screen</div>} />
        </Routes>
      </Theme>
    </MemoryRouter>,
  )
}

describe('ApplicantDetailScreen', () => {
  it('shows the candidate profile and starting Shortlist/Reject button labels', () => {
    renderDetail(INITIAL_POSTED_JOBS, vi.fn())
    expect(screen.getByRole('heading', { name: 'Kiran Kumar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Shortlist' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument()
  })

  it('a candidate already on the shortlist shows "Shortlisted" instead of "Shortlist"', () => {
    renderDetail(INITIAL_POSTED_JOBS, vi.fn(), 'priya-sharma')
    expect(screen.getByRole('button', { name: 'Shortlisted' })).toBeInTheDocument()
  })

  it('clicking Shortlist adds the candidate to shortlistedIds', async () => {
    const user = userEvent.setup()
    let jobs = INITIAL_POSTED_JOBS
    const setJobs = vi.fn((updater) => {
      jobs = updater(jobs)
    })
    renderDetail(jobs, setJobs)

    await user.click(screen.getByRole('button', { name: 'Shortlist' }))

    const updatedJob = jobs.find((j) => j.id === JOB.id)
    expect(updatedJob.shortlistedIds).toContain(CANDIDATE_ID)
    expect(updatedJob.rejectedIds).not.toContain(CANDIDATE_ID)
  })

  it('clicking Reject after Shortlist moves the candidate from shortlisted to rejected', async () => {
    const user = userEvent.setup()
    let jobs = INITIAL_POSTED_JOBS
    const setJobs = vi.fn((updater) => {
      jobs = updater(jobs)
    })
    const { rerender } = renderDetail(jobs, setJobs)

    await user.click(screen.getByRole('button', { name: 'Shortlist' }))
    rerender(
      <MemoryRouter initialEntries={[`/company/${COMPANY_ID}/dashboard/jobs/${JOB.id}/applicants/${CANDIDATE_ID}`]}>
        <Theme>
          <Routes>
            <Route
              path="/company/:id/dashboard/jobs/:jobId/applicants/:candidateId"
              element={<ApplicantDetailScreen jobs={jobs} setJobs={setJobs} />}
            />
          </Routes>
        </Theme>
      </MemoryRouter>,
    )
    expect(screen.getByRole('button', { name: 'Shortlisted' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reject' }))

    const updatedJob = jobs.find((j) => j.id === JOB.id)
    expect(updatedJob.rejectedIds).toContain(CANDIDATE_ID)
    // Rejecting removes the candidate from the shortlist — a candidate
    // shouldn't be able to sit in both lists at once.
    expect(updatedJob.shortlistedIds).not.toContain(CANDIDATE_ID)
  })

  it('"Schedule Interview" navigates to the schedule-interview screen', async () => {
    const user = userEvent.setup()
    renderDetail(INITIAL_POSTED_JOBS, vi.fn())

    await user.click(screen.getByRole('button', { name: 'Schedule Interview' }))

    expect(await screen.findByText('Schedule Interview Screen')).toBeInTheDocument()
  })

  it('shows a not-found state for an unknown candidate id', () => {
    renderDetail(INITIAL_POSTED_JOBS, vi.fn(), 'does-not-exist')
    expect(screen.getByText('Applicant not found.')).toBeInTheDocument()
  })
})
