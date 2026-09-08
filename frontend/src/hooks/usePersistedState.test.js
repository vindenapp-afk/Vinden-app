import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import usePersistedState, { resetPersistedState } from './usePersistedState.js'

describe('usePersistedState', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('seeds from the initial value when nothing is stored', () => {
    const { result } = renderHook(() => usePersistedState('phase', 'auth'))
    expect(result.current[0]).toBe('auth')
  })

  it('accepts a lazy initializer, calling it only once', () => {
    const init = vi.fn(() => ({ seeded: true }))
    const { result, rerender } = renderHook(() => usePersistedState('profile', init))
    expect(result.current[0]).toEqual({ seeded: true })
    rerender()
    expect(init).toHaveBeenCalledTimes(1)
  })

  it('mirrors state updates to localStorage under the hatch: prefix', () => {
    const { result } = renderHook(() => usePersistedState('phase', 'auth'))
    act(() => result.current[1]('app'))
    expect(window.localStorage.getItem('hatch:phase')).toBe(JSON.stringify('app'))
  })

  it('rehydrates from a value a previous hook instance stored', () => {
    const first = renderHook(() => usePersistedState('posts', []))
    act(() => first.result.current[1](['a', 'b']))

    const second = renderHook(() => usePersistedState('posts', []))
    expect(second.result.current[0]).toEqual(['a', 'b'])
  })

  it('falls back to the initial value when the stored JSON is corrupt', () => {
    window.localStorage.setItem('hatch:profile', '{not valid json')
    const { result } = renderHook(() => usePersistedState('profile', { fallback: true }))
    expect(result.current[0]).toEqual({ fallback: true })
  })

  it('falls back gracefully when localStorage.getItem throws', () => {
    const spy = vi.spyOn(window.localStorage.__proto__, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled')
    })
    const { result } = renderHook(() => usePersistedState('phase', 'auth'))
    expect(result.current[0]).toBe('auth')
    spy.mockRestore()
  })

  it('does not throw when localStorage.setItem throws on write', () => {
    const spy = vi.spyOn(window.localStorage.__proto__, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded')
    })
    const { result } = renderHook(() => usePersistedState('phase', 'auth'))
    expect(() => act(() => result.current[1]('app'))).not.toThrow()
    spy.mockRestore()
  })
})

describe('resetPersistedState', () => {
  const originalLocation = window.location

  beforeEach(() => {
    window.localStorage.clear()
    delete window.location
    window.location = { ...originalLocation, href: originalLocation.href }
  })

  afterEach(() => {
    window.location = originalLocation
  })

  it('removes only hatch:-prefixed keys and reloads to /', () => {
    window.localStorage.setItem('hatch:phase', '"app"')
    window.localStorage.setItem('hatch:profile', '{}')
    window.localStorage.setItem('unrelated-app-key', 'keep-me')

    resetPersistedState()

    expect(window.localStorage.getItem('hatch:phase')).toBeNull()
    expect(window.localStorage.getItem('hatch:profile')).toBeNull()
    expect(window.localStorage.getItem('unrelated-app-key')).toBe('keep-me')
    expect(window.location.href).toBe('/')
  })
})
