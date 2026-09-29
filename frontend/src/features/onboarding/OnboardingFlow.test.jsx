import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders, screen, waitFor } from '../../test/test-utils.jsx'
import OnboardingFlow from './OnboardingFlow.jsx'
import { INTERESTS } from '../../data/mockData.js'

describe('OnboardingFlow', () => {
  it('walks the full wizard (name -> avatar -> role -> role details -> interests -> communities -> done) and calls onComplete with the collected data', async () => {
    const user = userEvent.setup()
    const onComplete = vi.fn()
    renderWithProviders(<OnboardingFlow onComplete={onComplete} />)

    // Step 1: Name — Continue is disabled until both fields have text.
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
    await user.type(screen.getByPlaceholderText('John'), 'Ada')
    await user.type(screen.getByPlaceholderText('Doe'), 'Lovelace')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    // Step 2: Avatar — Continue is disabled until a preset (or upload) is picked.
    expect(await screen.findByText('Add your profile picture')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
    const avatarGrid = screen.getByText('Pick avatar').parentElement
    const [firstPreset] = avatarGrid.querySelectorAll('.tap-target')
    await user.click(firstPreset)
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    // Step 3: Roles — pick "Student", which selects the ROLE_FORMS config
    // the next step (role-detail) reads.
    expect(await screen.findByText('Tell us about yourself')).toBeInTheDocument()
    await user.click(screen.getByText('Student'))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    // Step 4: Role details — its Continue is never disabled (no required
    // fields), so just advance without filling anything in.
    await screen.findByRole('button', { name: 'Continue' })
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    // Step 5: Interests — gated at 3+ selections.
    expect(await screen.findByText('Tell us about your studies')).toBeInTheDocument()
    const interestsButton = screen.getByRole('button', { name: 'Continue' })
    expect(interestsButton).toBeDisabled()
    await user.click(screen.getByText(INTERESTS[0]))
    await user.click(screen.getByText(INTERESTS[1]))
    expect(interestsButton).toBeDisabled()
    await user.click(screen.getByText(INTERESTS[2]))
    expect(interestsButton).toBeEnabled()
    await user.click(interestsButton)

    // Step 6: Join communities — never gated, "Continue" always works.
    expect(await screen.findByText('Join communities')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    // Step 7: All set — final CTA hands the accumulated data to onComplete.
    expect(await screen.findByText('Welcome to Your New Beginning')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /let's start/i }))

    expect(onComplete).toHaveBeenCalledTimes(1)
    const data = onComplete.mock.calls[0][0]
    expect(data.firstName).toBe('Ada')
    expect(data.lastName).toBe('Lovelace')
    expect(data.avatar).toEqual({ type: 'preset', id: 'avatar-0', color: '#6366F1', col: 0, row: 0 })
    expect(data.roles).toEqual(['student'])
    expect(data.interests).toEqual([INTERESTS[0], INTERESTS[1], INTERESTS[2]])
  })

  it('lets a role be joined and then unjoined on the communities step without blocking Continue', async () => {
    const user = userEvent.setup()
    const onComplete = vi.fn()
    renderWithProviders(<OnboardingFlow onComplete={onComplete} />)

    await user.type(screen.getByPlaceholderText('John'), 'Grace')
    await user.type(screen.getByPlaceholderText('Doe'), 'Hopper')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    const avatarGrid = (await screen.findByText('Pick avatar')).parentElement
    await user.click(avatarGrid.querySelectorAll('.tap-target')[1])
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await screen.findByText('Tell us about yourself')
    await user.click(screen.getByText('Founder'))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await screen.findByRole('button', { name: 'Continue' })
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await screen.findByText('Tell us about your studies')
    await user.click(screen.getByText(INTERESTS[3]))
    await user.click(screen.getByText(INTERESTS[4]))
    await user.click(screen.getByText(INTERESTS[5]))
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await screen.findByText('Join communities')
    const [joinButton] = screen.getAllByRole('button', { name: 'Join Community' })
    await user.click(joinButton)
    expect(await screen.findByRole('button', { name: 'Joined' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Joined' }))
    expect(await screen.findAllByRole('button', { name: 'Join Community' })).not.toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByText('Welcome to Your New Beginning')
    await user.click(screen.getByRole('button', { name: /let's start/i }))

    expect(onComplete.mock.calls[0][0].communities).toEqual([])
  })

  it('uploading a photo on the avatar step stores a data: URL, not a blob: object URL', async () => {
    // Regression test: AvatarStep used to call URL.createObjectURL(file),
    // which produces a blob: URL that's revoked the moment the tab unloads —
    // so a persisted profile would render a blank avatar after any reload.
    // It now reads the file as a data: URL instead, which survives being
    // written to and read back from localStorage.
    const user = userEvent.setup()
    const onComplete = vi.fn()
    renderWithProviders(<OnboardingFlow onComplete={onComplete} />)

    await user.type(screen.getByPlaceholderText('John'), 'Marie')
    await user.type(screen.getByPlaceholderText('Doe'), 'Curie')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await screen.findByText('Add your profile picture')
    const file = new File(['fake-image-bytes'], 'photo.png', { type: 'image/png' })
    const fileInput = document.querySelector('input[type="file"]')
    await user.upload(fileInput, file)

    // FileReader reads the file asynchronously, so Continue only flips to
    // enabled once its onload fires — findByRole alone would resolve the
    // moment the (already-present, still-disabled) button exists, not once
    // it's actually enabled, so this needs to poll the enabled state itself.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled()
    })
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await screen.findByText('Tell us about yourself')
    await user.click(screen.getByText('Student'))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('button', { name: 'Continue' })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByText('Tell us about your studies')
    await user.click(screen.getByText(INTERESTS[0]))
    await user.click(screen.getByText(INTERESTS[1]))
    await user.click(screen.getByText(INTERESTS[2]))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByText('Join communities')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByText('Welcome to Your New Beginning')
    await user.click(screen.getByRole('button', { name: /let's start/i }))

    const { avatar } = onComplete.mock.calls[0][0]
    expect(avatar.type).toBe('upload')
    expect(avatar.src).toMatch(/^data:image\/png;base64,/)
  })
})
