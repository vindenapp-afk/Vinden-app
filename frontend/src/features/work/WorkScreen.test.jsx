import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Theme } from '@radix-ui/themes'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WorkScreen from './WorkScreen.jsx'

const hooks = vi.hoisted(() => ({ feed: vi.fn(), library: vi.fn(), more: vi.fn() }))
vi.mock('../../services/works.hooks.js', () => ({ useWorkFeed: hooks.feed, useWorkLibrary: hooks.library }))
vi.mock('../../state/AuthProvider.jsx', () => ({ useAuth: () => ({ user: { id: 'viewer', username: 'qa_web' } }) }))
const card = (id, title) => ({ id, title, authorName: 'QA Web', skills: ['React'], intents: [], myVouchedSkills: [], dateLabel: 'Oct 2026', typeLabel: 'Case study', cover: '#edf4ff', vouchCount: 0, commentCount: 0, viewCount: 0 })
const result = (works = []) => ({ data: { works, isEmpty: !works.length }, hasNextPage: false, fetchNextPage: hooks.more, isFetchingNextPage: false })
const mount = () => render(<Theme><MemoryRouter initialEntries={['/work']}><WorkScreen /></MemoryRouter></Theme>)
afterEach(cleanup)
beforeEach(() => { vi.clearAllMocks(); hooks.feed.mockReturnValue(result()); hooks.library.mockReturnValue(result()) })

describe('reference Work library journeys', () => {
  it('loads the signed-in portfolio and saved work independently', async () => {
    mount(); const user = userEvent.setup(); const tabs = within(screen.getByRole('group', { name: 'Work views' }))
    await user.click(tabs.getByRole('button', { name: 'My Work' }))
    expect(hooks.library).toHaveBeenLastCalledWith('mine', 'qa_web')
    expect(screen.getByRole('heading', { name: 'Show Your Work' })).toBeVisible()
    await user.click(tabs.getByRole('button', { name: 'Saved' }))
    expect(hooks.library).toHaveBeenLastCalledWith('saved', 'qa_web')
    expect(screen.getByRole('heading', { name: 'Your saved work' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Explore Work' }))
    expect(tabs.getByRole('button', { name: 'Discover' })).toHaveAttribute('aria-pressed', 'true')
  })
  it('filters the loaded portfolio by title, author and skill', async () => {
    hooks.library.mockReturnValue(result([card('one', 'Campus website'), { ...card('two', 'Research report'), skills: ['Writing'] }]))
    mount(); const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'My Work' }))
    await user.type(screen.getByRole('textbox', { name: 'Search work' }), 'React')
    expect(screen.getByText('Campus website')).toBeVisible()
    expect(screen.queryByText('Research report')).not.toBeInTheDocument()
    await user.clear(screen.getByRole('textbox', { name: 'Search work' }))
    await user.type(screen.getByRole('textbox', { name: 'Search work' }), 'unmatched')
    expect(screen.getByRole('heading', { name: 'No work found' })).toBeVisible()
  })
  it('can page past saved posts that contain no work', async () => {
    hooks.library.mockReturnValue({ ...result(), hasNextPage: true })
    mount(); const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Saved', exact: true }))
    await user.click(screen.getByRole('button', { name: 'Load more', exact: true }))
    expect(hooks.more).toHaveBeenCalledOnce()
  })
})
