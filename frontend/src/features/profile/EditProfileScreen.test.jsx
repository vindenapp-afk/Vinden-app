import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Theme } from '@radix-ui/themes'
import { it, expect, vi } from 'vitest'
import EditProfileScreen from './EditProfileScreen.jsx'

const { update, refresh } = vi.hoisted(() => ({ update: { mutate: vi.fn(), isPending: false }, refresh: vi.fn().mockResolvedValue(null) }))
vi.mock('../../state/AuthProvider.jsx', () => ({ useAuth: () => ({ user: { username: 'ada' }, refresh }) }))
vi.mock('../../components/QueryBoundary.jsx', () => ({ default: ({ children }) => children }))
vi.mock('../../services/media.hooks.js', () => ({ useMediaUpload: () => ({}) }))
vi.mock('../../services/profile.hooks.js', () => ({
  useProfile: () => ({ data: { user: { firstName: 'Ada', lastName: 'Lovelace', skills: [], socialLinks: [], experiences: [], educations: [] } } }),
  useProfileMutations: () => ({ update, addSocialLink: { isPending: false } }),
}))

it('blocks blank names and saves trimmed name changes with session refresh', async () => {
  render(<MemoryRouter><Theme><EditProfileScreen /></Theme></MemoryRouter>)
  const user = userEvent.setup()
  await user.clear(screen.getByLabelText('First name'))
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Enter your first name.')
  expect(update.mutate).not.toHaveBeenCalled()
  await user.type(screen.getByLabelText('First name'), '  Grace  ')
  await user.clear(screen.getByLabelText('Last name'))
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))
  expect(update.mutate).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Grace', lastName: '' }), expect.any(Object))
  await update.mutate.mock.calls[0][1].onSuccess()
  expect(refresh).toHaveBeenCalledTimes(1)
})
