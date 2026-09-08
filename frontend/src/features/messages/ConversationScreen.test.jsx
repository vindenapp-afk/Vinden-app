import { Theme } from '@radix-ui/themes'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { CONVERSATIONS } from '../../data/messagesData.js'
import ConversationScreen from './ConversationScreen.jsx'

const convo = CONVERSATIONS[0]

// Reads its conversation id from the route, so — like JobDetailScreen —
// it needs a real matched <Route>, not just a bare MemoryRouter wrapper.
function renderConversation(id = convo.id) {
  return render(
    <MemoryRouter initialEntries={[`/messages/${id}`]}>
      <Theme>
        <Routes>
          <Route path="/messages/:id" element={<ConversationScreen />} />
        </Routes>
      </Theme>
    </MemoryRouter>,
  )
}

describe('ConversationScreen', () => {
  it('sends a typed message and appends it to the thread', async () => {
    const user = userEvent.setup()
    renderConversation()

    const input = screen.getByLabelText('Message')
    await user.type(input, 'Hey, are we still on for tomorrow?')
    await user.click(screen.getByLabelText('Send'))

    expect(await screen.findByText('Hey, are we still on for tomorrow?')).toBeInTheDocument()
    expect(input).toHaveValue('')
    // The new bubble is appended, not replacing history.
    expect(screen.getAllByText(convo.messages[0].text).length).toBeGreaterThan(0)
  })

  it('pressing Enter in the composer also sends the message', async () => {
    const user = userEvent.setup()
    renderConversation()

    await user.type(screen.getByLabelText('Message'), 'Sending with Enter{Enter}')

    expect(await screen.findByText('Sending with Enter')).toBeInTheDocument()
  })

  it('does not send an empty or whitespace-only draft', async () => {
    const user = userEvent.setup()
    renderConversation()

    await user.type(screen.getByLabelText('Message'), '   ')
    await user.keyboard('{Enter}')

    // Composer still shows the mic/attachment icons rather than a Send
    // button, since `draft.trim()` is what decides which pair renders.
    expect(screen.getByLabelText('Voice call')).toBeInTheDocument()
    expect(screen.queryByLabelText('Send')).not.toBeInTheDocument()
  })

  it('replying to a message shows a reply preview above the composer, which a sent message then carries', async () => {
    const user = userEvent.setup()
    renderConversation()

    await user.click(screen.getAllByLabelText('Reply')[0])
    expect(await screen.findByText(new RegExp(`Replying to`))).toBeInTheDocument()

    await user.type(screen.getByLabelText('Message'), 'Replying now')
    await user.click(screen.getByLabelText('Send'))

    expect(await screen.findByText('Replying now')).toBeInTheDocument()
    // The reply banner clears once the reply is sent.
    expect(screen.queryByText(/Replying to/)).not.toBeInTheDocument()
  })

  it('the "..." menu mutes and blocks the conversation, and blocking swaps the composer for an Unblock banner', async () => {
    const user = userEvent.setup()
    renderConversation()

    await user.click(screen.getByLabelText('More'))
    await user.click(screen.getByRole('menuitem', { name: /Mute/ }))
    expect(await screen.findByText('Muted')).toBeInTheDocument()

    await user.click(screen.getByLabelText('More'))
    await user.click(screen.getByRole('menuitem', { name: /^Block/ }))

    expect(await screen.findByText(new RegExp(`You've blocked ${convo.name}`))).toBeInTheDocument()
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Unblock' }))
    expect(await screen.findByLabelText('Message')).toBeInTheDocument()
  })

  it('shows a not-found fallback for an unknown conversation id', () => {
    renderConversation('does-not-exist')
    expect(screen.getByText('Conversation not found.')).toBeInTheDocument()
  })
})
