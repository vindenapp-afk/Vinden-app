import { act, renderHook, waitFor } from '@testing-library/react'
import { Suspense } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider } from '@hatch/api/ApiProvider'
import { useConnectionActions } from './connections.hooks.js'
import { useHomeFeed } from './feed.hooks.js'

const getToken = () => 'fixture-token'
function setup(fetchResponse) {
  vi.stubGlobal('fetch', vi.fn(fetchResponse))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const wrapper = ({ children }) => <QueryClientProvider client={client}><ApiProvider baseUrl="https://fixture.test/api/v1" getToken={getToken}><Suspense fallback={null}>{children}</Suspense></ApiProvider></QueryClientProvider>
  return { ...renderHook(() => ({ feed: useHomeFeed(), actions: useConnectionActions() }), { wrapper }), client }
}
const feed = state => ({ items: [{ id: 'post', postType: 'text', author: { id: 'author', firstName: 'Ananya' }, connectionState: state }], isEmpty: false })
const response = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
afterEach(() => vi.unstubAllGlobals())

describe('connection changes in the home feed', () => {
  it('refreshes loaded feed cards after a successful request', async () => {
    let state = 'none'
    const hook = setup((url, options) => {
      if (options.method === 'POST') { state = 'pending'; return Promise.resolve(response({ id: 'connection', state })) }
      return Promise.resolve(response(feed(state)))
    })
    await waitFor(() => expect(hook.result.current?.feed.data.cards[0].connectionState).toBe('none'))
    await act(async () => { await hook.result.current.actions.connect.mutateAsync('author') })
    await waitFor(() => expect(hook.result.current.feed.data.cards[0].connectionState).toBe('pending'))
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/feed/home'))).toHaveLength(2)
    hook.unmount(); hook.client.clear()
  })

  it('keeps the disconnected state when a request fails', async () => {
    const hook = setup((url, options) => Promise.resolve(options.method === 'POST' ? response({ message: 'Cannot connect' }, 409) : response(feed('none'))))
    await waitFor(() => expect(hook.result.current?.feed.data.cards[0].connectionState).toBe('none'))
    await act(async () => { await expect(hook.result.current.actions.connect.mutateAsync('author')).rejects.toThrow('Cannot connect') })
    expect(hook.result.current.feed.data.cards[0].connectionState).toBe('none')
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/feed/home'))).toHaveLength(1)
    hook.unmount(); hook.client.clear()
  })
})
