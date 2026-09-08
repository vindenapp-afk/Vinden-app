import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderWithProviders, screen } from '../../test/test-utils.jsx'

const threadData = vi.fn()
const sendMutate = vi.fn()
const markReadMutate = vi.fn()
const prefsMutate = vi.fn()

vi.mock('../../services/messages.hooks.js', () => ({
  useThread: () => ({ data: threadData() }),
  useSendMessage: () => ({ mutate: sendMutate, isPending: false }),
  useMarkRead: () => ({ mutate: markReadMutate }),
  useConversationPrefs: () => ({ mutate: prefsMutate }),
  useConversationMeta: () => ({ id: 'c1', name: 'Ada Lovelace', type: 'direct', avatarColor: '#333', online: true }),
  useConversationPresence: () => {},
}))
vi.mock('../../realtime/SocketProvider.jsx', () => ({
  useSocketEmit: () => vi.fn(),
  useSocketEvent: () => {},
}))
vi.mock('../../state/AuthProvider.jsx', async (importOriginal) => ({
  ...(await importOriginal()),
  useAuth: () => ({ user: { id: 'me-1' } }),
}))
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => vi.fn(),
  useParams: () => ({ id: 'c1' }),
}))

const { default: ConversationScreen } = await import('./ConversationScreen.jsx')

const MSG = (id, from, text) => ({
  id, from, senderId: from === 'me' ? 'me-1' : 'them-1', sender: 'Ada', text,
  time: '7:04 PM', createdAt: new Date().toISOString(), read: false, deleted: false,
})

beforeEach(() => {
  threadData.mockReturnValue({
    messages: [MSG('m1', 'them', 'Hey there')],
    raw: [{ id: 'm1', createdAt: new Date().toISOString() }],
  })
  sendMutate.mockReset()
  markReadMutate.mockReset()
})

describe('ConversationScreen', () => {
  it('renders the thread and the peer name', () => {
    renderWithProviders(<ConversationScreen />, { route: '/messages/c1' })
    expect(screen.getByText('Hey there')).toBeInTheDocument()
    expect(screen.getAllByText('Ada Lovelace').length).toBeGreaterThan(0)
  })

  it('typing a message and clicking Send calls the send mutation and clears the input', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ConversationScreen />, { route: '/messages/c1' })
    const input = screen.getByLabelText('Message')
    await user.type(input, 'On for tomorrow?')
    await user.click(screen.getByLabelText('Send'))
    expect(sendMutate).toHaveBeenCalledWith('On for tomorrow?')
    expect(input).toHaveValue('')
  })

  it('Enter in the composer also sends', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ConversationScreen />, { route: '/messages/c1' })
    await user.type(screen.getByLabelText('Message'), 'Sending with Enter{Enter}')
    expect(sendMutate).toHaveBeenCalledWith('Sending with Enter')
  })

  it('does not send a whitespace-only draft', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ConversationScreen />, { route: '/messages/c1' })
    await user.type(screen.getByLabelText('Message'), '   {Enter}')
    expect(sendMutate).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Send')).toBeDisabled()
  })

  it('the "..." menu mutes the conversation', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ConversationScreen />, { route: '/messages/c1' })
    await user.click(screen.getByLabelText('More'))
    await user.click(screen.getByRole('menuitem', { name: /Mute/ }))
    expect(prefsMutate).toHaveBeenCalledWith({ isMuted: true })
  })
})
