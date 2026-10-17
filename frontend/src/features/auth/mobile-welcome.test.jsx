import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WelcomeScreen from '../../../../mobile/app/(auth)/welcome'

const google = vi.hoisted(() => ({ configured: false, hook: vi.fn(), request: vi.fn(), signIn: vi.fn() }))
vi.mock('react-native', () => ({ Alert: { alert: vi.fn() } }))
vi.mock('expo-router', () => ({ router: { push: vi.fn() } }))
vi.mock('@hatch/ui', () => ({
  Box: ({ children }) => <div>{children}</div>,
  Text: ({ children }) => <span>{children}</span>,
}))
vi.mock('../../../../mobile/src/state/AuthProvider', () => ({ useAuth: () => ({ signInWithGoogle: google.signIn }) }))
vi.mock('../../../../mobile/src/utils/googleSignIn', () => ({
  isGoogleSignInConfigured: () => google.configured,
  useGoogleIdToken: () => { google.hook(); return google.request },
}))
vi.mock('../../../../mobile/src/features/auth/authUi', () => ({
  AUTH: { controlHeight: 48 },
  AuthScreen: ({ children }) => <main>{children}</main>,
  FieldError: ({ children }) => <p>{children}</p>,
  PillButton: ({ label, disabled, onPress }) => <button disabled={disabled} onClick={onPress}>{label}</button>,
  ProviderButton: ({ label, disabled, onPress }) => <button disabled={disabled} onClick={onPress}>{label}</button>,
}))
vi.mock('../../../../mobile/src/features/auth/PillField', () => ({ PillField: () => <input aria-label="Email" /> }))
vi.mock('../../../../mobile/src/features/auth/GoogleGlyph', () => ({ GoogleGlyph: () => null }))
vi.mock('../../../../mobile/src/features/auth/AppleGlyph', () => ({ AppleGlyph: () => null }))

beforeEach(() => {
  vi.clearAllMocks()
  google.configured = false
  google.request.mockResolvedValue('test-google-id-token')
  google.signIn.mockResolvedValue({})
})
afterEach(cleanup)

describe('mobile Google sign-in availability', () => {
  it('hides Google and does not initialize OAuth when staging has no client ID', () => {
    render(<WelcomeScreen />)
    expect(screen.queryByRole('button', { name: 'Sign in with Google' })).not.toBeInTheDocument()
    expect(google.hook).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
  })

  it('exchanges the Google credential when the build configures a client ID', async () => {
    google.configured = true
    render(<WelcomeScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }))
    await waitFor(() => expect(google.signIn).toHaveBeenCalledWith('test-google-id-token'))
    expect(google.request).toHaveBeenCalledOnce()
  })
})
