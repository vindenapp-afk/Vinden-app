import { describe, expect, it } from 'vitest'
import { ApiError, shouldRetryQuery } from './ApiError.js'

const err = (status) => new ApiError('x', { status })

describe('shouldRetryQuery', () => {
  it.each([400, 401, 403, 404, 409, 422, 429])('never retries a definitive %i', (status) => {
    expect(shouldRetryQuery(0, err(status))).toBe(false)
  })

  it.each([0, 408, 500, 502, 503])('retries a transient %i, but only twice', (status) => {
    expect(shouldRetryQuery(0, err(status))).toBe(true)
    expect(shouldRetryQuery(1, err(status))).toBe(true)
    expect(shouldRetryQuery(2, err(status))).toBe(false)
  })

  it('retries non-ApiError failures (e.g. a thrown TypeError) a bounded number of times', () => {
    expect(shouldRetryQuery(0, new TypeError('boom'))).toBe(true)
    expect(shouldRetryQuery(2, new TypeError('boom'))).toBe(false)
  })
})
