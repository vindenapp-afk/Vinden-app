import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Theme } from '@radix-ui/themes'
import { afterEach, expect, it, vi } from 'vitest'
import PostCard from './PostCard.jsx'

afterEach(cleanup)
const post = { id: 'post-1', name: 'A Person', authorId: 'author-1', authorUsername: 'a-person', connectionState: 'none', text: 'Short update', avatarColor: '#5558f0', time: '1h ago', likes: 1, comments: 2, reposts: 0 }
const mount = (props) => render(<MemoryRouter><Theme><PostCard post={post} {...props} /></Theme></MemoryRouter>)

it('shows real media and author avatar rather than treating image URLs as colors', () => {
  mount({ post: { ...post, image: '/photo.png', avatarUrl: '/avatar.png' } })
  expect(screen.getByAltText('Post attachment')).toHaveAttribute('src', '/photo.png')
  expect(screen.getByAltText('')).toHaveAttribute('src', '/avatar.png')
  expect(screen.queryByText('Read more')).not.toBeInTheDocument()
  fireEvent.error(screen.getByAltText('Post attachment'))
  expect(screen.getByText(/Image unavailable/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(screen.getByAltText('Post attachment')).toBeVisible()
})

it('routes profile, connect, and repost actions to their handlers', async () => {
  const profile = vi.fn(), connect = vi.fn(), repost = vi.fn()
  mount({ onOpenProfile: profile, onConnect: connect, onRepost: repost })
  const user = userEvent.setup()
  await user.click(screen.getByText('A Person'))
  expect(profile).toHaveBeenCalledWith('a-person')
  await user.click(screen.getByRole('button', { name: 'Connect' }))
  expect(connect).toHaveBeenCalledWith('author-1')
  await user.click(screen.getByRole('button', { name: 'Repost' }))
  expect(repost).toHaveBeenCalledWith('post-1')
})

it('supports keyboard expansion and renders work titles and summaries', async () => {
  mount({ post: { ...post, text: '', title: 'Designing Hatch', summary: 'A long summary. '.repeat(20) } })
  expect(screen.getByText('Designing Hatch')).toBeVisible()
  const user = userEvent.setup(), more = screen.getByRole('button', { name: 'Read more' })
  more.focus(); await user.keyboard('{Enter}')
  expect(screen.queryByRole('button', { name: 'Read more' })).not.toBeInTheDocument()
})
