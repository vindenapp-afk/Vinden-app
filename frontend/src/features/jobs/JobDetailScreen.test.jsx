import { Theme } from '@radix-ui/themes'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { JOBS } from '../../data/jobsData.js'
import JobDetailScreen from './JobDetailScreen.jsx'

const job = JOBS[0]

// JobDetailScreen reads its job id from the route (useParams), so — unlike
// the other screens tested here — it needs an actual matched <Route>, not
// just a MemoryRouter wrapper around it.
function renderJobDetail({ profile, setProfile } = {}) {
  return render(
    <MemoryRouter initialEntries={[`/jobs/${job.id}`]}>
      <Theme>
        <Routes>
          <Route path="/jobs/:id" element={<JobDetailScreen profile={profile} setProfile={setProfile} />} />
        </Routes>
      </Theme>
    </MemoryRouter>,
  )
}

describe('JobDetailScreen', () => {
  it('applies to the job and shows the Applied badge instead of the Apply button', async () => {
    const user = userEvent.setup()
    let profile = { savedJobIds: [], appliedJobIds: [] }
    const setProfile = vi.fn((updater) => {
      profile = updater(profile)
    })

    const { rerender } = renderJobDetail({ profile, setProfile })

    expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Apply' }))

    expect(setProfile).toHaveBeenCalledTimes(1)
    expect(profile.appliedJobIds).toEqual([job.id])

    // The component doesn't re-render itself from the mutated local
    // `profile` var above, so simulate what App's re-render (with the
    // updated profile coming back down as a prop) would actually show.
    rerender(
      <MemoryRouter initialEntries={[`/jobs/${job.id}`]}>
        <Theme>
          <Routes>
            <Route path="/jobs/:id" element={<JobDetailScreen profile={profile} setProfile={setProfile} />} />
          </Routes>
        </Theme>
      </MemoryRouter>,
    )
    expect(screen.getByText('Applied')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument()
  })

  it('toggles saving the job on and off via the bookmark button', async () => {
    const user = userEvent.setup()
    let profile = { savedJobIds: [], appliedJobIds: [] }
    const setProfile = vi.fn((updater) => {
      profile = updater(profile)
    })
    const { rerender } = renderJobDetail({ profile, setProfile })

    // Both the header bookmark icon and the bottom "Save" button toggle the
    // same state, so "Save" matches two accessible names here — the header
    // one (aria-label="Save") is enough to exercise the toggle.
    await user.click(screen.getAllByRole('button', { name: 'Save' })[0])
    expect(profile.savedJobIds).toEqual([job.id])

    // Like the Apply test above: the screen only knows the new saved state
    // once the updated profile comes back down as a prop, so simulate that.
    rerender(
      <MemoryRouter initialEntries={[`/jobs/${job.id}`]}>
        <Theme>
          <Routes>
            <Route path="/jobs/:id" element={<JobDetailScreen profile={profile} setProfile={setProfile} />} />
          </Routes>
        </Theme>
      </MemoryRouter>,
    )
    await user.click(screen.getAllByRole('button', { name: 'Save' })[0])
    expect(profile.savedJobIds).toEqual([])
  })

  it('shows a not-found fallback for an unknown job id', () => {
    render(
      <MemoryRouter initialEntries={['/jobs/does-not-exist']}>
        <Theme>
          <Routes>
            <Route path="/jobs/:id" element={<JobDetailScreen profile={null} setProfile={vi.fn()} />} />
          </Routes>
        </Theme>
      </MemoryRouter>,
    )
    expect(screen.getByText('Job not found.')).toBeInTheDocument()
  })
})
