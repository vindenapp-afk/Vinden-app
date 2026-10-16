import { render, act } from '@testing-library/react'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'

// A controllable socket.io-client double: records handlers so a test can fire
// "connect" / "disconnect" itself.
const sockets = []
vi.mock('socket.io-client', () => ({
  io: vi.fn(() => {
    const handlers = {}
    const socket = {
      connected: false,
      on: vi.fn((ev, fn) => { handlers[ev] = fn }),
      off: vi.fn(),
      emit: vi.fn(),
      connect: vi.fn(() => { socket.connected = true; handlers.connect?.() }),
      disconnect: vi.fn(),
      fire: (ev, ...args) => handlers[ev]?.(...args),
    }
    sockets.push(socket)
    return socket
  }),
}))

// Stable identities: the provider's connect effect depends on them.
const auth = { status: 'authenticated', user: { id: 'u1' }, getToken: async () => 'token' }
vi.mock('../state/AuthProvider.jsx', () => ({ useAuth: () => auth }))
const queryClient = { invalidateQueries: vi.fn() }
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => queryClient }))

import { SocketProvider } from './SocketProvider.jsx'

const flush = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve() }) }

describe('SocketProvider — reconnect and heartbeat', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    sockets.length = 0
  })
  afterEach(() => vi.useRealTimers())

  const mount = async () => {
    render(<SocketProvider><span /></SocketProvider>)
    await flush()
    return sockets[0]
  }

  it('sends a heartbeat only while connected and stops when the server drops us', async () => {
    const s = await mount()
    s.connected = true
    act(() => s.fire('connect'))

    act(() => vi.advanceTimersByTime(30_000))
    expect(s.emit).toHaveBeenCalledWith('ping')

    s.emit.mockClear()
    s.connected = false
    act(() => s.fire('disconnect', 'io server disconnect'))
    act(() => vi.advanceTimersByTime(3_000)) // before the first retry
    expect(s.emit).not.toHaveBeenCalled()
  })

  it('retries after a server-initiated disconnect, with backoff, and restarts the heartbeat', async () => {
    const s = await mount()
    s.connected = true
    act(() => s.fire('connect'))
    s.connected = false
    act(() => s.fire('disconnect', 'io server disconnect'))

    expect(s.connect).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(5_000)) // 1st retry: 5s
    expect(s.connect).toHaveBeenCalledTimes(1)

    // the double's connect() flips connected and fires "connect" → heartbeat resumes
    s.emit.mockClear()
    act(() => vi.advanceTimersByTime(30_000))
    expect(s.emit).toHaveBeenCalledWith('ping')
  })

  it('gives up after a bounded number of server-initiated retries', async () => {
    const s = await mount()
    // a session the server keeps rejecting: connect() "succeeds" locally but the
    // server closes it again each time
    s.connect.mockImplementation(() => { s.connected = false })
    s.connected = false
    for (let i = 0; i < 12; i++) {
      act(() => s.fire('disconnect', 'io server disconnect'))
      act(() => vi.advanceTimersByTime(40_000))
    }
    expect(s.connect.mock.calls.length).toBe(5)
  })

  it('does not retry for a network-level disconnect (socket.io handles those itself)', async () => {
    const s = await mount()
    act(() => s.fire('disconnect', 'transport close'))
    act(() => vi.advanceTimersByTime(60_000))
    expect(s.connect).not.toHaveBeenCalled()
  })
})

describe('SocketProvider — onboarding gate', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    sockets.length = 0
  })
  afterEach(() => {
    delete auth.route
    vi.useRealTimers()
  })

  // The gateway rejects users who have not finished onboarding. Connecting
  // before then burned the bounded retries, leaving a freshly onboarded user
  // with no realtime until a reload.
  it('waits for onboarding to finish, then connects', async () => {
    auth.route = 'onboarding'
    const { rerender } = render(<SocketProvider><span /></SocketProvider>)
    await flush()
    expect(sockets).toHaveLength(0)

    auth.route = 'home'
    rerender(<SocketProvider><span /></SocketProvider>)
    await flush()
    expect(sockets).toHaveLength(1)
  })
})
