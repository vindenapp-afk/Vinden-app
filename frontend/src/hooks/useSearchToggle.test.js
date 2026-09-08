import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useSearchToggle } from './useSearchToggle.js'

describe('useSearchToggle', () => {
  it('starts closed with an empty query', () => {
    const { result } = renderHook(() => useSearchToggle())
    expect(result.current.searchOpen).toBe(false)
    expect(result.current.query).toBe('')
  })

  it('toggleSearch opens it, and typing updates the query', () => {
    const { result } = renderHook(() => useSearchToggle())
    act(() => result.current.toggleSearch())
    expect(result.current.searchOpen).toBe(true)

    act(() => result.current.setQuery('design'))
    expect(result.current.query).toBe('design')
  })

  it('toggleSearch closes it again and clears whatever was typed', () => {
    const { result } = renderHook(() => useSearchToggle())
    act(() => result.current.toggleSearch())
    act(() => result.current.setQuery('design'))
    act(() => result.current.toggleSearch())

    expect(result.current.searchOpen).toBe(false)
    expect(result.current.query).toBe('')
  })

  it('closeSearch closes and clears even without going through toggleSearch', () => {
    const { result } = renderHook(() => useSearchToggle())
    act(() => result.current.openSearch())
    act(() => result.current.setQuery('remote'))
    act(() => result.current.closeSearch())

    expect(result.current.searchOpen).toBe(false)
    expect(result.current.query).toBe('')
  })
})
