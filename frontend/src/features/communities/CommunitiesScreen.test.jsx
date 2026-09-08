import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'

// --- mock the communities data layer -------------------------------------
const mine = vi.fn()
const recommended = vi.fn()
const toggleMutate = vi.fn()

vi.mock('../../services/communities.hooks.js', () => ({
  useMyCommunities: () => ({ data: mine() }),
  useRecommendedCommunities: () => ({ data: recommended() }),
  useToggleMembership: () => ({ mutate: toggleMutate, isPending: false }),
}))

const { default: CommunitiesScreen } = await import('./CommunitiesScreen.jsx')

const CARD = (id, name) => ({
  id,
  name,
  description: `About ${name}`,
  visibility: 'public',
  memberCount: 1200,
  memberCountLabel: '1.2K members',
  postsCountLabel: null,
  tags: [],
  socialProof: '1.2K members',
  color: 'indigo',
  cover: 'linear-gradient(135deg,#6366F1,#8B5CF6)',
  joined: false,
})

beforeEach(() => {
  mine.mockReturnValue([])
  recommended.mockReturnValue([CARD('c1', 'Designers'), CARD('c2', 'Builders'), CARD('c3', 'Writers')])
  toggleMutate.mockClear()
})

describe('CommunitiesScreen', () => {
  it('shows the empty state on Joined when the viewer has no communities', () => {
    renderWithProviders(<CommunitiesScreen />, { route: '/community' })
    expect(screen.getByText('No communities yet')).toBeInTheDocument()
  })

  it('Discover lists communities the viewer has not joined; joining one calls the toggle mutation', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CommunitiesScreen />, { route: '/community' })

    await user.click(screen.getByText('Discover communities'))
    expect(await screen.findByText('Designers')).toBeInTheDocument()

    const [firstJoin] = screen.getAllByRole('button', { name: 'Join Community' })
    await user.click(firstJoin)

    expect(toggleMutate).toHaveBeenCalledWith({ id: 'c1', joined: false })
  })

  it('a joined community shows under Joined with a Joined button that leaves it', async () => {
    mine.mockReturnValue([{ ...CARD('c1', 'Designers'), joined: true }])
    recommended.mockReturnValue([CARD('c2', 'Builders')])
    const user = userEvent.setup()
    renderWithProviders(<CommunitiesScreen />, { route: '/community' })

    expect(screen.getByText('Designers')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Joined' }))
    expect(toggleMutate).toHaveBeenCalledWith({ id: 'c1', joined: true })
  })

  it('search filters the Discover list by name', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CommunitiesScreen />, { route: '/community' })

    await user.click(screen.getByText('Discover communities'))
    await screen.findByText('Designers')

    await user.click(screen.getByLabelText('Search'))
    await user.type(screen.getByPlaceholderText('Search communities'), 'zzz-no-match')

    expect(screen.getByText(/No communities match/)).toBeInTheDocument()
    expect(screen.queryByText('Designers')).not.toBeInTheDocument()
  })
})
