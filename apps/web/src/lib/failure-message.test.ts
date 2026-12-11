import { describe, expect, it } from 'vitest'
import { failureMessage } from './failure-message'

describe('failureMessage', () => {
  it('says the server cannot be reached when it cannot', () => {
    expect(failureMessage({ status: 0, error: { message: 'x' } })).toBe('The server cannot be reached right now.')
  })

  it('prefers the specific reason from the details over the generic message', () => {
    expect(
      failureMessage({
        status: 400,
        error: { message: 'Invalid request', details: [{ path: 'period', message: 'Wanjiru Kamau was hired on 2026-01-15, after 2025-12' }] },
      }),
    ).toBe('Wanjiru Kamau was hired on 2026-01-15, after 2025-12')
  })

  it('falls back to the message when there are no usable details', () => {
    expect(failureMessage({ status: 404, error: { message: 'Employee not found' } })).toBe('Employee not found')
    expect(failureMessage({ status: 400, error: { message: 'Invalid request', details: [] } })).toBe('Invalid request')
    expect(failureMessage({ status: 400, error: { message: 'Invalid request', details: 'odd' } })).toBe('Invalid request')
    expect(failureMessage({ status: 400, error: { message: 'Invalid request', details: [{ path: 'x' }] } })).toBe('Invalid request')
  })
})