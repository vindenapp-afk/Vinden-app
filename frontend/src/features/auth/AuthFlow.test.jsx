import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'
import AuthFlow from './AuthFlow.jsx'
import { MOCK_ACCOUNT } from './LoginPasswordStep.jsx'

async function fillOtp(user, code) {
  const digitInputs = screen.getAllByRole('textbox')
  for (let i = 0; i < code.length; i++) {
    await user.type(digitInputs[i], code[i])
  }
}

describe('AuthFlow', () => {
  it('logs in with the mock account and calls onComplete', async () => {
    const user = userEvent.setup()
    const onComplete = vi.fn()
    renderWithProviders(<AuthFlow onComplete={onComplete} />)

    // Landing: the mock account's email routes straight to the password step
    // (skipping OTP), since AuthFlow treats it as an existing account.
    await user.type(screen.getByPlaceholderText('joe@gmail.com'), MOCK_ACCOUNT.email)
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByText('Login')).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText('Enter password'), MOCK_ACCOUNT.password)
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(onComplete).toHaveBeenCalledWith({ email: MOCK_ACCOUNT.email })
  })

  it('shows an error and does not complete when the login password is wrong', async () => {
    const user = userEvent.setup()
    const onComplete = vi.fn()
    renderWithProviders(<AuthFlow onComplete={onComplete} />)

    await user.type(screen.getByPlaceholderText('joe@gmail.com'), MOCK_ACCOUNT.email)
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await user.type(await screen.findByPlaceholderText('Enter password'), 'WrongPassword1!')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByText('Incorrect password. Please try again.')).toBeInTheDocument()
    expect(onComplete).not.toHaveBeenCalled()
  })

  it('signs up a new email through OTP + password creation and calls onComplete', async () => {
    const user = userEvent.setup()
    const onComplete = vi.fn()
    renderWithProviders(<AuthFlow onComplete={onComplete} />)

    await user.type(screen.getByPlaceholderText('joe@gmail.com'), 'new.person@hatch.com')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByText('Verify Your Email')).toBeInTheDocument()
    await fillOtp(user, '123456')
    await user.click(screen.getByRole('button', { name: 'Verify' }))

    await screen.findByPlaceholderText('Enter password')
    const [passwordField, confirmField] = screen.getAllByPlaceholderText(/password/i)
    await user.type(passwordField, 'Sup3r$ecret')
    await user.type(confirmField, 'Sup3r$ecret')
    await user.click(screen.getByRole('button', { name: 'Create Password' }))

    expect(await screen.findByText('Account Successfully Created')).toBeInTheDocument()
    // AccountCreatedStep's own CTA hands control back to App via onComplete.
    await user.click(screen.getByRole('button', { name: /get started/i }))
    expect(onComplete).toHaveBeenCalledWith({ email: 'new.person@hatch.com' })
  })

  it('rejects an incorrect OTP and keeps the user on the verify step', async () => {
    const user = userEvent.setup()
    renderWithProviders(<AuthFlow onComplete={vi.fn()} />)

    await user.type(screen.getByPlaceholderText('joe@gmail.com'), 'new.person@hatch.com')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await fillOtp(user, '000000')
    await user.click(screen.getByRole('button', { name: 'Verify' }))

    expect(await screen.findByText('Incorrect code. Please check and try again.')).toBeInTheDocument()
  })
})
