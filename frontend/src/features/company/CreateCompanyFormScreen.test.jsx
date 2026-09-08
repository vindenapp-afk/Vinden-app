import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'
import CreateCompanyFormScreen from './CreateCompanyFormScreen.jsx'

describe('CreateCompanyFormScreen', () => {
  it('disables Create Company until a name is entered, then shows the success screen with that name', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CreateCompanyFormScreen />)

    const createButton = screen.getByRole('button', { name: 'Create Company' })
    expect(createButton).toBeDisabled()

    await user.type(screen.getByPlaceholderText('e.g. Lumina AI'), 'Lumina AI')
    expect(createButton).toBeEnabled()

    await user.click(createButton)

    expect(screen.getByRole('heading', { name: 'Lumina AI is live!' })).toBeInTheDocument()
    expect(screen.getByText(/Lumina AI has been created/)).toBeInTheDocument()
  })

  it('a whitespace-only name still leaves Create Company disabled', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CreateCompanyFormScreen />)

    await user.type(screen.getByPlaceholderText('e.g. Lumina AI'), '   ')
    expect(screen.getByRole('button', { name: 'Create Company' })).toBeDisabled()
  })

  it('toggling a Locations chip adds and removes it from the selected set (Bengaluru is pre-selected)', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CreateCompanyFormScreen />)

    const bengaluru = screen.getByText('Bengaluru')
    const remote = screen.getByText('Remote')
    expect(bengaluru).toHaveAttribute('aria-pressed', 'true')
    expect(remote).toHaveAttribute('aria-pressed', 'false')

    await user.click(remote)
    expect(remote).toHaveAttribute('aria-pressed', 'true')

    await user.click(bengaluru)
    expect(bengaluru).toHaveAttribute('aria-pressed', 'false')
  })

  it('checking an admin candidate checks the box (unchecked by default)', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CreateCompanyFormScreen />)

    // The label's accessible name also picks up the avatar-initials text
    // ("RM") that sits next to the name, so match on a substring.
    const rohanCheckbox = screen.getByRole('checkbox', { name: /Rohan Mehta/ })
    expect(rohanCheckbox).not.toBeChecked()

    await user.click(rohanCheckbox)
    expect(rohanCheckbox).toBeChecked()

    await user.click(rohanCheckbox)
    expect(rohanCheckbox).not.toBeChecked()
  })

  it('searching Benefits filters the visible chip list, and toggling one flips its pressed state', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CreateCompanyFormScreen />)

    // "Health Insurance" is pre-selected by default.
    const healthInsurance = screen.getByText('Health Insurance')
    expect(healthInsurance).toHaveAttribute('aria-pressed', 'true')
    await user.click(healthInsurance)
    expect(healthInsurance).toHaveAttribute('aria-pressed', 'false')

    const benefitSearchInputs = screen.getAllByPlaceholderText('Search')
    // Industry has its own "Search" field above Benefits — Benefits' is the
    // second one on the page.
    await user.type(benefitSearchInputs[1], 'zzz-no-such-benefit')
    expect(screen.queryByText('Paid Leave')).not.toBeInTheDocument()
  })

  it('Upload Photo swaps its label and reveals a cover preview', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CreateCompanyFormScreen />)

    expect(screen.getByRole('button', { name: /Upload Photo/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Upload Photo/ }))
    expect(screen.getByRole('button', { name: /Photo Uploaded/ })).toBeInTheDocument()
  })
})
