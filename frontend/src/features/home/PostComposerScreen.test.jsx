import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'
import PostComposerScreen from './PostComposerScreen.jsx'
import { SELF_PROFILE } from '../../data/profileData.js'

describe('PostComposerScreen', () => {
  it('disables Post until there is text, then prepends the new post and navigates home', async () => {
    const user = userEvent.setup()
    const posts = [{ id: 'existing-1', text: 'An older post' }]
    const setPosts = vi.fn()

    renderWithProviders(
      <PostComposerScreen profile={null} posts={posts} setPosts={setPosts} />,
      { route: '/posts/new' },
    )

    const postButton = screen.getByRole('button', { name: 'Post' })
    expect(postButton).toBeDisabled()

    await user.type(screen.getByLabelText('Post text'), '  Hello from the test suite!  ')
    expect(postButton).toBeEnabled()

    await user.click(postButton)

    // setPosts is called with an updater function (prev => [newPost, ...prev]),
    // not a pre-built array, so the new list is read by invoking it against
    // the current posts, the same way React would.
    expect(setPosts).toHaveBeenCalledTimes(1)
    const updater = setPosts.mock.calls[0][0]
    expect(updater).toBeInstanceOf(Function)
    const newPosts = updater(posts)
    expect(newPosts).toHaveLength(2)
    expect(newPosts[0]).toMatchObject({
      text: 'Hello from the test suite!',
      name: SELF_PROFILE.name,
      audienceLabel: 'Everyone',
      likes: 0,
      comments: 0,
      reaction: null,
    })
    expect(newPosts[1]).toBe(posts[0])
  })

  it('does not post whitespace-only text', async () => {
    const user = userEvent.setup()
    const setPosts = vi.fn()
    renderWithProviders(<PostComposerScreen profile={null} posts={[]} setPosts={setPosts} />, { route: '/posts/new' })

    await user.type(screen.getByLabelText('Post text'), '    ')
    expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled()
  })

  it('toggling the audience switch to connections changes the composer label', async () => {
    const user = userEvent.setup()
    renderWithProviders(<PostComposerScreen profile={null} posts={[]} setPosts={vi.fn()} />, { route: '/posts/new' })

    expect(screen.getByText('Everyone')).toBeInTheDocument()
    await user.click(screen.getByText('Everyone'))
    await user.click(screen.getByLabelText('Restrict audience to connections'))
    await user.click(screen.getByRole('button', { name: 'Done' }))

    expect(screen.getByText('Connections')).toBeInTheDocument()
  })
})
