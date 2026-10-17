import { afterEach, describe, expect, it, vi } from 'vitest'
import { Routes, Route } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { renderWithProviders, screen, waitFor } from '../../test/test-utils.jsx'

vi.mock('../../services/profile.hooks.js', () => ({
  useProfile: () => ({
    data: {
      user: {
        id: 'grace-id', username: 'grace', firstName: 'Grace', lastName: 'Hopper',
        aboutMe: 'A'.repeat(200), experiences: [], educations: [], skills: [], socialLinks: [],
        connectionCount: 0,
      },
      connectionState: 'none',
    },
  }),
  useProfilePosts: vi.fn(),
  useTimeline: vi.fn(),
}))
vi.mock('../../services/connections.hooks.js', () => ({
  useConnectionActions: () => ({ connect: { mutate: vi.fn(), isPending: false } }),
}))

const { default: ProfileScreen } = await import('./ProfileScreen.jsx')

function renderProfile() {
  return renderWithProviders(
    <Routes><Route path="/profile/:id" element={<ProfileScreen />} /></Routes>,
    { route: '/profile/grace' },
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('profile actions', () => {
  it('opens native sharing from the menu and exposes Read more to keyboard users', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, share })
    const user = userEvent.setup()
    renderProfile()

    const more = await screen.findByRole('button', { name: 'Read more' })
    more.focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('button', { name: 'Read more' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'More' }))
    await user.click(screen.getByRole('menuitem', { name: 'Share Profile' }))
    await waitFor(() => expect(share).toHaveBeenCalledWith({
      title: 'Grace Hopper on Vinden', url: `${window.location.origin}/profile/grace`,
    }))
  })

  it('copies the profile link when native sharing is unavailable', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText }, share: undefined })
    expect(navigator.share).toBeUndefined()
    expect(navigator.clipboard.writeText).toBe(writeText)
    renderProfile()

    await user.click(await screen.findByRole('button', { name: 'More' }))
    await user.click(screen.getByRole('menuitem', { name: 'Share Profile' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/profile/grace`))

    writeText.mockClear()
    await user.click(screen.getByRole('button', { name: 'More' }))
    await user.click(screen.getByRole('menuitem', { name: 'Copy Link' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/profile/grace`))
  })
})
