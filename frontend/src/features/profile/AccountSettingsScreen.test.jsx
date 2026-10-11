import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Theme } from '@radix-ui/themes'
import { afterEach, expect, it, vi } from 'vitest'
import AccountSettingsScreen from './AccountSettingsScreen.jsx'

const update = vi.hoisted(() => ({ isPending: false, mutate: vi.fn() }))
vi.mock('../../services/settings.hooks.js', () => ({ useAccountSettings: () => ({ data: { email: 'person@example.com', mobile: '1234567890', countryCode: '+91', displayLanguage: 'English', location: 'Bengaluru' }, update }) }))
afterEach(() => { cleanup(); update.mutate.mockClear() })
it('keeps Update disabled until changed, saves the edited values, and keeps email read-only', async () => {
  render(<MemoryRouter><Theme><AccountSettingsScreen /></Theme></MemoryRouter>)
  const user = userEvent.setup(), button = screen.getByRole('button', { name: 'Update' })
  expect(button).toBeDisabled()
  expect(screen.getByLabelText('Email Address')).toHaveAttribute('readonly')
  await user.clear(screen.getByLabelText('Location')); await user.type(screen.getByLabelText('Location'), 'Mumbai')
  expect(button).toBeEnabled(); await user.click(button)
  expect(update.mutate).toHaveBeenCalledWith({ mobile: '1234567890', countryCode: '+91', displayLanguage: 'English', location: 'Mumbai' }, expect.any(Object))
})
