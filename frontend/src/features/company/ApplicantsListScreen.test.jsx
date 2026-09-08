import { Theme } from '@radix-ui/themes'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { INITIAL_POSTED_JOBS } from '../../data/companyDashboardData.js'
import ApplicantsListScreen from './ApplicantsListScreen.jsx'

const COMPANY_ID = 'netskope'
const job = INITIAL_POSTED_JOBS[0] // 5 applicants: arjun-verma, priya-sharma, kiran-kumar, rohan-singh, diya-patel

// Reads :id and :jobId from the route, so — like the other employer-
// dashboard screens — it needs a real matched <Route>, not just a bare
// MemoryRouter wrapper. Rows navigate to the applicant-detail route, so
// that sibling is stubbed with a marker the same way JobDashboardScreen's
// tests stub "View Job".
function renderApplicants(jobs) {
  return render(
    <MemoryRouter initialEntries={[`/company/${COMPANY_ID}/dashboard/jobs/${job.id}/applicants`]}>
      <Theme>
        <Routes>
          <Route path="/company/:id/dashboard/jobs/:jobId/applicants" element={<ApplicantsListScreen jobs={jobs} />} />
          <Route path="/company/:id/dashboard/jobs/:jobId/applicants/:candidateId" element={<div>Applicant Detail Screen</div>} />
        </Routes>
      </Theme>
    </MemoryRouter>,
  )
}

describe('ApplicantsListScreen', () => {
  it('lists every applicant on the job', () => {
    renderApplicants(INITIAL_POSTED_JOBS)
    expect(screen.getByText('Arjun Verma')).toBeInTheDocument()
    expect(screen.getByText('Priya Sharma')).toBeInTheDocument()
    expect(screen.getByText('Kiran Kumar')).toBeInTheDocument()
    expect(screen.getByText('Rohan Singh')).toBeInTheDocument()
    expect(screen.getByText('Diya Patel')).toBeInTheDocument()
  })

  it('searching filters the list down to matching names', async () => {
    const user = userEvent.setup()
    renderApplicants(INITIAL_POSTED_JOBS)

    await user.type(screen.getByPlaceholderText('Search applicants'), 'priya')

    expect(screen.getByText('Priya Sharma')).toBeInTheDocument()
    expect(screen.queryByText('Arjun Verma')).not.toBeInTheDocument()
  })

  it('shows a no-match message for a search with no results', async () => {
    const user = userEvent.setup()
    renderApplicants(INITIAL_POSTED_JOBS)

    await user.type(screen.getByPlaceholderText('Search applicants'), 'zzz-nobody')

    expect(screen.getByText('No applicants match your search.')).toBeInTheDocument()
  })

  it('clicking an applicant row navigates to their detail screen', async () => {
    const user = userEvent.setup()
    renderApplicants(INITIAL_POSTED_JOBS)

    await user.click(screen.getByText('Arjun Verma'))

    expect(await screen.findByText('Applicant Detail Screen')).toBeInTheDocument()
  })

  it('shows a not-found state for an unknown job id', () => {
    render(
      <MemoryRouter initialEntries={[`/company/${COMPANY_ID}/dashboard/jobs/does-not-exist/applicants`]}>
        <Theme>
          <Routes>
            <Route path="/company/:id/dashboard/jobs/:jobId/applicants" element={<ApplicantsListScreen jobs={INITIAL_POSTED_JOBS} />} />
          </Routes>
        </Theme>
      </MemoryRouter>,
    )
    expect(screen.getByText('Job not found.')).toBeInTheDocument()
  })
})
