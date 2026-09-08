import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders, screen } from '../test/test-utils.jsx'
import ReactionPicker from './ReactionPicker.jsx'

describe('ReactionPicker', () => {
  it('renders the like count and a neutral thumbs-up when there is no reaction', () => {
    renderWithProviders(<ReactionPicker reaction={null} count={4} onChange={vi.fn()} />)
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.getByLabelText('Like')).toBeInTheDocument()
  })

  it('a real pointer click toggles the default Like reaction on', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    renderWithProviders(<ReactionPicker reaction={null} count={0} onChange={onChange} />)

    await user.click(screen.getByLabelText('Like'))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('like')
  })

  it('a real pointer click toggles an existing reaction off', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    renderWithProviders(<ReactionPicker reaction="like" count={1} onChange={onChange} />)

    await user.click(screen.getByLabelText(/Reaction: Like/))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('does not double-fire onChange for a single real click (pointerup + click)', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    renderWithProviders(<ReactionPicker reaction={null} count={0} onChange={onChange} />)

    await user.click(screen.getByLabelText('Like'))

    // userEvent.click fires a full pointerdown/pointerup/click sequence, just
    // like a real mouse click — this is the exact scenario the component's
    // `e.detail !== 0` guard exists to protect (see handleClick's comment):
    // without it, a genuine click would toggle the reaction twice.
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('a keyboard-dispatched click (detail === 0) still toggles the reaction once', () => {
    const onChange = vi.fn()
    renderWithProviders(<ReactionPicker reaction={null} count={0} onChange={onChange} />)

    // Simulates the app's global .tap-target keyboard handler, which calls
    // element.click() in response to Enter/Space — the DOM marks that
    // synthetic click with detail === 0, unlike a real pointer click.
    screen.getByLabelText('Like').click()

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('like')
  })
})
