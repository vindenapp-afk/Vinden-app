import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'
import CommunitiesScreen from './CommunitiesScreen.jsx'
import { COMMUNITIES } from '../../data/mockData.js'

function setup(profile) {
  let currentProfile = profile
  const setProfile = vi.fn((updater) => {
    currentProfile = updater(currentProfile)
  })
  const view = renderWithProviders(
    <CommunitiesScreen profile={currentProfile} setProfile={setProfile} communities={COMMUNITIES} />,
    { route: '/community' },
  )
  return {
    ...view,
    setProfile,
    getProfile: () => currentProfile,
    rerenderWithLatestProfile: () =>
      view.rerender(
        <CommunitiesScreen profile={currentProfile} setProfile={setProfile} communities={COMMUNITIES} />,
      ),
  }
}

describe('CommunitiesScreen', () => {
  it('shows the empty state on Joined when the profile has no communities yet', () => {
    setup({ communities: [] })
    expect(screen.getByText('No communities yet')).toBeInTheDocument()
  })

  it('switching to Discover lists communities not yet joined, and joining one calls setProfile', async () => {
    const user = userEvent.setup()
    const { setProfile, getProfile } = setup({ communities: [] })

    await user.click(screen.getByText('Discover communities'))

    expect(await screen.findByText(COMMUNITIES[0].name)).toBeInTheDocument()
    const [firstJoinButton] = screen.getAllByRole('button', { name: 'Join Community' })
    await user.click(firstJoinButton)

    expect(setProfile).toHaveBeenCalledTimes(1)
    expect(getProfile().communities).toContain(COMMUNITIES[0].id)
  })

  it('a community already in profile.communities shows under Joined with a Joined button, and leaving removes it', async () => {
    const user = userEvent.setup()
    const { rerenderWithLatestProfile, getProfile } = setup({ communities: [COMMUNITIES[0].id] })

    expect(screen.getByText(COMMUNITIES[0].name)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Joined' }))

    expect(getProfile().communities).toEqual([])
    rerenderWithLatestProfile()
    expect(screen.getByText('No communities yet')).toBeInTheDocument()
  })

  it('search filters the Discover list by community name', async () => {
    const user = userEvent.setup()
    setup({ communities: [] })

    await user.click(screen.getByText('Discover communities'))
    await screen.findByText(COMMUNITIES[0].name)

    await user.click(screen.getByLabelText('Search'))
    await user.type(screen.getByPlaceholderText('Search communities'), 'zzz-no-match')

    expect(screen.getByText(/No communities match/)).toBeInTheDocument()
    expect(screen.queryByText(COMMUNITIES[0].name)).not.toBeInTheDocument()
  })

  it('shows a "More to discover" suggestion strip on Joined while under the threshold, and joining from it works', async () => {
    const user = userEvent.setup()
    const { getProfile } = setup({ communities: [COMMUNITIES[0].id] })

    expect(screen.getByText('More to discover')).toBeInTheDocument()
    // The strip excludes whatever's already joined and offers up to 3 others.
    expect(screen.queryAllByText(COMMUNITIES[0].name)).toHaveLength(1)
    expect(screen.getByText(COMMUNITIES[1].name)).toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'Join' })[0])
    expect(getProfile().communities).toContain(COMMUNITIES[1].id)
  })

  it('hides the suggestion strip once enough communities are joined', () => {
    const joined = COMMUNITIES.slice(0, 3).map((c) => c.id)
    setup({ communities: joined })
    expect(screen.queryByText('More to discover')).not.toBeInTheDocument()
  })
})
