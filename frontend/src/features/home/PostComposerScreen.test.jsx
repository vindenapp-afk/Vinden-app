import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'

// Mock the create-post mutation hook so the composer doesn't hit the network.
const mutate = vi.fn()
vi.mock('../../services/content.hooks.js', () => ({
  useCreatePost: () => ({ mutate, isPending: false }),
}))

// The audience sheet reads the viewer's joined communities.
vi.mock('../../services/communities.hooks.js', () => ({
  useJoinedCommunitiesList: () => ({ data: [] }),
}))

// The image button uses the media-upload mutation.
vi.mock('../../services/media.hooks.js', () => ({
  useMediaUpload: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
}))

const { default: PostComposerScreen } = await import('./PostComposerScreen.jsx')

describe('PostComposerScreen', () => {
  beforeEach(() => {
    mutate.mockReset()
    navigate.mockReset()
  })

  it('disables Post until there is text, then calls createPost with the trimmed body', async () => {
    const user = userEvent.setup()
    renderWithProviders(<PostComposerScreen />, { route: '/posts/new' })

    const postButton = screen.getByRole('button', { name: 'Post' })
    expect(postButton).toBeDisabled()

    await user.type(screen.getByLabelText('Post text'), '  Hello from the test suite!  ')
    expect(postButton).toBeEnabled()

    await user.click(postButton)

    expect(mutate).toHaveBeenCalledTimes(1)
    expect(mutate.mock.calls[0][0]).toEqual({
      postType: 'text',
      contentText: 'Hello from the test suite!',
      visibility: 'everyone',
    })

    // navigate('/home') runs from the mutation's onSuccess — invoke it.
    mutate.mock.calls[0][1].onSuccess()
    expect(navigate).toHaveBeenCalledWith('/home')
  })

  it('does not post whitespace-only text', async () => {
    const user = userEvent.setup()
    renderWithProviders(<PostComposerScreen />, { route: '/posts/new' })

    await user.type(screen.getByLabelText('Post text'), '    ')
    expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled()
    expect(mutate).not.toHaveBeenCalled()
  })

  it('toggling the audience switch to connections sends visibility: connections', async () => {
    const user = userEvent.setup()
    renderWithProviders(<PostComposerScreen />, { route: '/posts/new' })

    await user.click(screen.getByText('Everyone'))
    await user.click(screen.getByLabelText('Restrict audience to connections'))
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getByText('Connections')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Post text'), 'hi')
    await user.click(screen.getByRole('button', { name: 'Post' }))
    expect(mutate.mock.calls[0][0].visibility).toBe('connections')
  })
})
