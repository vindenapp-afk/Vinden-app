import { act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'
import DataLegalSettingsScreen from './DataLegalSettingsScreen.jsx'

// resetPersistedState is unit-tested on its own in usePersistedState.test.js
// (that it clears hatch:-prefixed keys and reloads to /) — here it's mocked
// out so this screen's own two-step confirm flow can be tested without
// also triggering a real navigation/reload in jsdom.
vi.mock('../../hooks/usePersistedState.js', () => ({
  resetPersistedState: vi.fn(),
}))

describe('DataLegalSettingsScreen', () => {
  it('Reset Demo Data requires a second confirming tap before it actually resets', async () => {
    const { resetPersistedState } = await import('../../hooks/usePersistedState.js')
    const user = userEvent.setup()
    renderWithProviders(<DataLegalSettingsScreen />)

    await user.click(screen.getByRole('button', { name: 'Reset Demo Data' }))
    expect(resetPersistedState).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Confirm Reset' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Confirm Reset' }))
    expect(resetPersistedState).toHaveBeenCalledTimes(1)
  })

  it('Cancel on the Reset Demo Data confirm step backs out without resetting anything', async () => {
    const { resetPersistedState } = await import('../../hooks/usePersistedState.js')
    const user = userEvent.setup()
    renderWithProviders(<DataLegalSettingsScreen />)

    await user.click(screen.getByRole('button', { name: 'Reset Demo Data' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(resetPersistedState).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Reset Demo Data' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirm Reset' })).not.toBeInTheDocument()
  })

  it('Delete Account requires a second confirming tap, with a warning callout in between, before the account is scheduled for deletion', async () => {
    const user = userEvent.setup()
    renderWithProviders(<DataLegalSettingsScreen />)

    await user.click(screen.getByRole('button', { name: 'Delete Account' }))
    expect(screen.getByText(/can't be undone after the grace period ends/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Confirm Delete' }))

    expect(screen.getByText('Account scheduled for deletion')).toBeInTheDocument()
    expect(screen.getByText(/permanently deleted in 30 days/)).toBeInTheDocument()
  })

  it('Cancel on the Delete Account confirm step backs out without scheduling deletion', async () => {
    const user = userEvent.setup()
    renderWithProviders(<DataLegalSettingsScreen />)

    await user.click(screen.getByRole('button', { name: 'Delete Account' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.getByRole('button', { name: 'Delete Account' })).toBeInTheDocument()
    expect(screen.queryByText('Account scheduled for deletion')).not.toBeInTheDocument()
  })

  it('Request Data Export swaps its own label temporarily rather than requiring a second confirm', () => {
    // Plain fireEvent (not userEvent) here — userEvent's own internal waits
    // don't mix cleanly with a faked clock, and a synchronous click is all
    // this handler needs.
    vi.useFakeTimers()
    renderWithProviders(<DataLegalSettingsScreen />)

    fireEvent.click(screen.getByRole('button', { name: 'Request Data Export' }))
    expect(screen.getByRole('button', { name: 'Export requested — check your email' })).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(2500)
    })
    expect(screen.getByRole('button', { name: 'Request Data Export' })).toBeInTheDocument()

    vi.useRealTimers()
  })
})
