import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'

// Mock the events data layer so the screen renders without the network.
const listResult = vi.fn()
vi.mock('../../services/events.hooks.js', () => ({
  useEventList: (params) => {
    listResult.lastParams = params
    return {
      data: listResult(),
      hasNextPage: false,
      fetchNextPage: vi.fn(),
      isFetchingNextPage: false,
    }
  },
}))

const { default: EventsScreen } = await import('./EventsScreen.jsx')

const CARD = (id, title) => ({
  id,
  title,
  section: 'hatch',
  poster: 'linear-gradient(135deg,#6366F1,#8B5CF6)',
  posterHeadline: title,
  posterDateBadge: '11 Sep',
  posterTimeBadge: '3:00 PM',
  dateLine: 'Thu, 11 Sep · 3:00 – 5:00 PM',
  venue: 'Online',
  attendeesLabel: '1/2 going',
  isAttending: false,
  isSaved: false,
  host: { name: '', role: '' },
})

beforeEach(() => {
  listResult.mockReturnValue({ events: [CARD('e1', 'System Design 101')], recommendations: [] })
})

describe('EventsScreen', () => {
  it('groups discover events into separate reference rails', () => {
    listResult.mockReturnValue({ events: [CARD('e1', 'Hatch talk'), { ...CARD('e2', 'Community meetup'), section: 'community' }], recommendations: [] })
    renderWithProviders(<EventsScreen />, { route: '/events' })
    expect(screen.getByRole('region', { name: 'Vinden Events' })).toHaveTextContent('Hatch talk')
    expect(screen.getByRole('region', { name: 'Community Events' })).toHaveTextContent('Community meetup')
    expect(screen.getByRole('button', { name: 'Discover' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('button', { name: 'View All' })).toHaveLength(2)
  })
  it('renders the discover list from the events hook', () => {
    renderWithProviders(<EventsScreen />, { route: '/events' })
    expect(screen.getAllByText('System Design 101').length).toBeGreaterThan(0)
    expect(listResult.lastParams).toMatchObject({ scope: 'discover', chip: 'all' })
  })

  it('switching to My Events queries the mine scope', async () => {
    const user = userEvent.setup()
    renderWithProviders(<EventsScreen />, { route: '/events' })
    await user.click(screen.getByText('My Events'))
    expect(listResult.lastParams).toMatchObject({ scope: 'mine' })
  })

  it('picking a chip changes the chip param', async () => {
    const user = userEvent.setup()
    renderWithProviders(<EventsScreen />, { route: '/events' })
    await user.click(screen.getByText('Upcoming'))
    expect(listResult.lastParams).toMatchObject({ chip: 'upcoming' })
  })

  it('shows the empty state when there are no events', () => {
    listResult.mockReturnValue({ events: [], recommendations: [] })
    renderWithProviders(<EventsScreen />, { route: '/events' })
    expect(screen.getByText('No events to show')).toBeInTheDocument()
  })
})
