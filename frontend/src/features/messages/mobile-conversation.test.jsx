import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Platform } from 'react-native'
import ConversationScreen from '../../../../mobile/src/features/messages/ConversationScreen'

const send = vi.hoisted(() => vi.fn())
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  View: ({ children }) => <div>{children}</div>,
  Pressable: ({ children, onPress }) => <button onClick={onPress}>{children}</button>,
  KeyboardAvoidingView: ({ children, behavior }) => <section data-testid="keyboard-layout" data-behavior={behavior}>{children}</section>,
  FlatList: ({ data, renderItem, ListEmptyComponent }) => <div>{data.length ? data.map(item => <div key={item.id}>{renderItem({ item })}</div>) : ListEmptyComponent}</div>,
  Alert: { alert: vi.fn() },
  Image: () => null,
}))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }))
vi.mock('expo-router', () => ({ router: { back: vi.fn(), push: vi.fn() } }))
vi.mock('@hatch/ui', () => ({
  Box: ({ children }) => <div>{children}</div>,
  Text: ({ children }) => <span>{children}</span>,
  Avatar: () => null, Icon: () => null, Button: () => null, Spinner: () => null,
  IconButton: ({ accessibilityLabel, disabled, onPress }) => <button aria-label={accessibilityLabel} disabled={disabled} onClick={onPress} />,
  TextField: ({ accessibilityLabel, value, onChangeText, onSubmitEditing }) => <input aria-label={accessibilityLabel} value={value} onChange={event => onChangeText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') onSubmitEditing() }} />,
}))
vi.mock('../../../../mobile/src/components/QueryBoundary', () => ({ QueryBoundary: ({ children }) => children, DefaultErrorState: () => null }))
vi.mock('../../../../mobile/src/components/BottomSheet', () => ({ BottomSheet: () => null }))
vi.mock('../../../../mobile/src/features/communities/communityUi', () => ({
  C: { line: '#eee' }, Label: () => null, Pill: () => null,
  Notice: ({ message }) => message ? <p role="alert">{message}</p> : null,
}))
vi.mock('../../../../mobile/src/state/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))
vi.mock('../../../../mobile/src/realtime/SocketProvider', () => ({ useSocketEmit: () => vi.fn(), useSocketEvent: () => {} }))
vi.mock('../../../../mobile/src/services/messages.hooks', () => ({
  useThread: () => ({ data: { messages: [], raw: [] } }),
  useSendMessage: () => ({ mutate: send, isPending: false }),
  useMarkRead: () => ({ mutate: vi.fn() }),
  useConversationPrefs: () => ({ mutate: vi.fn(), isPending: false }),
  useConversationMeta: () => ({ name: 'QA peer', type: 'direct' }),
  useConversationPresence: () => {},
}))
vi.mock('../../../../mobile/src/services/messages', () => ({ dayLabel: () => 'Today' }))
vi.mock('../../../../mobile/src/services/media.hooks', () => ({ useMediaUpload: () => ({ isPending: false }) }))
vi.mock('../../../../mobile/src/utils/pickImage', () => ({ pickImage: vi.fn() }))

beforeEach(() => { send.mockReset(); Platform.OS = 'android' })
afterEach(cleanup)

describe('native message composer', () => {
  it('uses Android height avoidance and keeps the draft until sending succeeds', () => {
    render(<ConversationScreen id="conversation-1" />)
    expect(screen.getByTestId('keyboard-layout')).toHaveAttribute('data-behavior', 'height')
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Native reply' } })
    fireEvent.click(screen.getByLabelText('Send'))
    expect(send).toHaveBeenCalledWith('Native reply', expect.any(Object))
    expect(screen.getByLabelText('Message')).toHaveValue('Native reply')
    act(() => send.mock.calls[0][1].onSuccess())
    expect(screen.getByLabelText('Message')).toHaveValue('')
  })

  it('preserves a failed draft and displays the send error for retry', () => {
    render(<ConversationScreen id="conversation-1" />)
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Retry this reply' } })
    fireEvent.click(screen.getByLabelText('Send'))
    act(() => send.mock.calls[0][1].onError(new Error('Could not send. Try again.')))
    expect(screen.getByLabelText('Message')).toHaveValue('Retry this reply')
    expect(screen.getByRole('alert')).toHaveTextContent('Could not send. Try again.')
  })

  it('retains iOS padding avoidance', () => {
    Platform.OS = 'ios'
    render(<ConversationScreen id="conversation-1" />)
    expect(screen.getByTestId('keyboard-layout')).toHaveAttribute('data-behavior', 'padding')
  })
})
