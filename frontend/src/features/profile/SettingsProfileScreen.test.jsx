import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Theme } from '@radix-ui/themes'
import { beforeEach, describe, it, expect, vi } from 'vitest'
import SettingsProfileScreen from './SettingsProfileScreen.jsx'

const { auth, update } = vi.hoisted(() => ({
  auth: { user: null, refresh: vi.fn() },
  update: { mutate: vi.fn(), isPending: false },
}))
vi.mock('../../state/AuthProvider.jsx', () => ({ useAuth: () => auth }))
vi.mock('../../services/profile.hooks.js', () => ({ useProfileMutations: () => ({ update }) }))

const renderScreen = () => render(<MemoryRouter><Theme><SettingsProfileScreen /></Theme></MemoryRouter>)

beforeEach(() => {
  auth.user = { id: 'u1', username: 'admin', firstName: 'Admin', lastName: '' }
  auth.refresh = vi.fn().mockResolvedValue(null)
  update.mutate = vi.fn()
  update.isPending = false
})

describe('SettingsProfileScreen', () => {
  it('shows the signed-in user\'s real names and never the demo fallback', () => {
    renderScreen()
    expect(screen.getByLabelText('First Name')).toHaveValue('Admin')
    expect(screen.getByLabelText('Last Name')).toHaveValue('')
    expect(screen.queryByDisplayValue('Jizan')).toBeNull()
    expect(screen.queryByDisplayValue('K')).toBeNull()
    expect(screen.queryByText(/Jizan/)).toBeNull()
  })

  it('renders empty fields (not demo values) when the user has no names yet', () => {
    auth.user = { id: 'u1', username: 'admin', firstName: '', lastName: '' }
    renderScreen()
    expect(screen.getByLabelText('First Name')).toHaveValue('')
    expect(screen.getByLabelText('Last Name')).toHaveValue('')
  })

  it('has no "Pronounce as" field (nothing persists it)', () => {
    renderScreen()
    expect(screen.queryByLabelText('Pronounce as')).toBeNull()
  })

  it('saves trimmed names through the profile mutation and refreshes the user', async () => {
    renderScreen()
    const user = userEvent.setup()
    await user.clear(screen.getByLabelText('First Name'))
    await user.type(screen.getByLabelText('First Name'), '  Grace  ')
    await user.type(screen.getByLabelText('Last Name'), '  Hopper ')
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))

    expect(update.mutate).toHaveBeenCalledTimes(1)
    const [body, callbacks] = update.mutate.mock.calls[0]
    expect(body).toEqual({ firstName: 'Grace', lastName: 'Hopper' })
    expect(screen.queryByRole('status')).toBeNull() // no success before the server confirms

    await callbacks.onSuccess()
    expect(auth.refresh).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('status')).toHaveTextContent('Profile saved.')
    expect(screen.getByRole('button', { name: 'Saved!' })).toBeInTheDocument()
  })

  it('blocks an empty (or whitespace-only) first name without calling the API', async () => {
    renderScreen()
    const user = userEvent.setup()
    await user.clear(screen.getByLabelText('First Name'))
    await user.type(screen.getByLabelText('First Name'), '   ')
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your first name.')
    expect(update.mutate).not.toHaveBeenCalled()
  })

  it('shows the API error and never reports success when the save fails', async () => {
    renderScreen()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    const [, callbacks] = update.mutate.mock.calls[0]
    callbacks.onError(new Error('Profile update failed'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Profile update failed')
    expect(screen.queryByRole('status')).toBeNull()
    expect(auth.refresh).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeInTheDocument()
  })

  it('shows a generic message when the error has none', async () => {
    renderScreen()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    update.mutate.mock.calls[0][1].onError({})
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save your profile. Please try again.')
  })

  it('shows a pending state and disables Save while the request is in flight', () => {
    update.isPending = true
    renderScreen()
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
  })
})
