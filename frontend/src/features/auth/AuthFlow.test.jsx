import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Theme } from '@radix-ui/themes'
import AuthFlow from './AuthFlow.jsx'

const auth = vi.hoisted(() => ({ signIn: vi.fn(), register: vi.fn(), verifyOtp: vi.fn(), forgotPassword: vi.fn(), resetPassword: vi.fn(), resendOtp: vi.fn() }))
vi.mock('../../state/AuthProvider.jsx', () => ({ useAuth: () => auth }))
vi.mock('../../utils/googleSignIn.js', () => ({ isGoogleSignInConfigured: () => false }))
beforeEach(() => { Object.values(auth).forEach((fn) => fn.mockReset().mockResolvedValue({})) })
afterEach(cleanup)
const mount = () => render(<Theme><AuthFlow /></Theme>)

describe('Reference authentication journeys', () => {
  it('validates email, preserves it for login, displays failure and retries', async () => {
    mount(); const user = userEvent.setup()
    expect(screen.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled()
    await user.type(screen.getByLabelText('Email'), 'person@example.com')
    await user.click(screen.getByRole('button', { name: 'Continue', exact: true }))
    expect(screen.getByLabelText('Email')).toHaveValue('person@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    auth.signIn.mockRejectedValueOnce(new Error('Incorrect password'))
    await user.click(screen.getByRole('button', { name: 'Continue', exact: true }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect password')
    await user.clear(screen.getByLabelText('Password')); await user.type(screen.getByLabelText('Password'), 'correct')
    await user.click(screen.getByRole('button', { name: 'Continue', exact: true }))
    await waitFor(() => expect(auth.signIn).toHaveBeenLastCalledWith({ email: 'person@example.com', password: 'correct' }))
  })
  it('registers only with a strong password and verifies a six-digit code', async () => {
    mount(); const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Create Account/ }))
    await user.type(screen.getByLabelText('Email'), 'new@example.com')
    await user.type(screen.getByLabelText('Password'), 'StrongPass1!')
    await user.click(screen.getByRole('button', { name: 'Continue', exact: true }))
    const code = await screen.findByLabelText('Verification code')
    expect(auth.register).toHaveBeenCalledWith({ email: 'new@example.com', password: 'StrongPass1!' })
    expect(screen.getByRole('button', { name: /Resend in/ })).toBeDisabled()
    fireEvent.change(code, { target: { value: '123456' } })
    await user.click(screen.getByRole('button', { name: 'Continue', exact: true }))
    await waitFor(() => expect(auth.verifyOtp).toHaveBeenCalledWith({ email: 'new@example.com', code: '123456' }))
  })
  it('resets a password through the backend and returns to login', async () => {
    mount(); const user = userEvent.setup()
    await user.type(screen.getByLabelText('Email'), 'person@example.com')
    await user.click(screen.getByRole('button', { name: 'Continue', exact: true }))
    await user.click(screen.getByRole('button', { name: 'Reset Password' }))
    await user.type(await screen.findByLabelText('Verification code'), '123456')
    await user.type(screen.getByLabelText('New password'), 'UpdatedPass1!')
    await user.click(screen.getByRole('button', { name: 'Continue', exact: true }))
    expect(await screen.findByRole('heading', { name: 'Password updated' })).toBeVisible()
    expect(auth.resetPassword).toHaveBeenCalledWith({ email: 'person@example.com', code: '123456', newPassword: 'UpdatedPass1!' })
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(screen.getByLabelText('Password')).toHaveValue('')
  })
})
