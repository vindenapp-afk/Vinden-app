import { act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'

vi.mock('../../hooks/usePersistedState.js', () => ({
  resetPersistedState: vi.fn(),
}))

// The account-lifecycle mutations call their `onSuccess` synchronously so the
// screen's own two-step confirm / label-swap flows can be tested without a network.
const exportMutate = vi.fn((_v, opts) => opts?.onSuccess?.())
const deletionMutate = vi.fn((_v, opts) => opts?.onSuccess?.())
vi.mock('../../services/settings.hooks.js', () => ({
  useAccountLifecycle: () => ({
    exportData: { mutate: exportMutate, isPending: false },
    requestDeletion: { mutate: deletionMutate, isPending: false },
    cancelDeletion: { mutate: vi.fn(), isPending: false },
  }),
}))

const { default: DataLegalSettingsScreen } = await import('./DataLegalSettingsScreen.jsx')

describe('DataLegalSettingsScreen', () => {
  it('Clear Local Data requires a second confirming tap before it actually resets', async () => {
    const { resetPersistedState } = await import('../../hooks/usePersistedState.js')
    const user = userEvent.setup()
    renderWithProviders(<DataLegalSettingsScreen />)

    await user.click(screen.getByRole('button', { name: 'Clear Local Data' }))
    expect(resetPersistedState).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Confirm Reset' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Confirm Reset' }))
    expect(resetPersistedState).toHaveBeenCalledTimes(1)
  })

  it('Cancel on the Clear Local Data confirm step backs out without resetting anything', async () => {
    const { resetPersistedState } = await import('../../hooks/usePersistedState.js')
    const user = userEvent.setup()
    renderWithProviders(<DataLegalSettingsScreen />)

    await user.click(screen.getByRole('button', { name: 'Clear Local Data' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(resetPersistedState).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Clear Local Data' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirm Reset' })).not.toBeInTheDocument()
  })

  it('Delete Account requires a second confirming tap, with a warning callout, then calls the API', async () => {
    const user = userEvent.setup()
    renderWithProviders(<DataLegalSettingsScreen />)

    await user.click(screen.getByRole('button', { name: 'Delete Account' }))
    expect(screen.getByText(/can't be undone after the grace period ends/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Confirm Delete' }))

    expect(deletionMutate).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Account scheduled for deletion')).toBeInTheDocument()
  })

  it('Cancel on the Delete Account confirm step backs out without calling the API', async () => {
    deletionMutate.mockClear()
    const user = userEvent.setup()
    renderWithProviders(<DataLegalSettingsScreen />)

    await user.click(screen.getByRole('button', { name: 'Delete Account' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(deletionMutate).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Delete Account' })).toBeInTheDocument()
  })

  it('Request Data Export calls the API and swaps its own label temporarily', () => {
    vi.useFakeTimers()
    renderWithProviders(<DataLegalSettingsScreen />)

    fireEvent.click(screen.getByRole('button', { name: 'Request Data Export' }))
    expect(exportMutate).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Export requested — check Notifications when ready' })).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.getByRole('button', { name: 'Request Data Export' })).toBeInTheDocument()

    vi.useRealTimers()
  })
})
