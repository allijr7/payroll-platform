import { describe, expect, it } from 'vitest'
import { fieldErrors, saved, stateFromApiFailure } from './forms'

describe('fieldErrors', () => {
  it('keeps the first message for each field', () => {
    expect(
      fieldErrors([
        { path: ['name'], message: 'Too short' },
        { path: ['name'], message: 'Bad characters' },
        { path: ['email'], message: 'Invalid' },
      ]),
    ).toEqual({ name: 'Too short', email: 'Invalid' })
  })
  it('accepts the API style where the path is a string', () => {
    expect(fieldErrors([{ path: 'kraPin', message: 'Bad PIN' }])).toEqual({ kraPin: 'Bad PIN' })
  })
  it('ignores issues without a field', () => {
    expect(fieldErrors([{ path: [], message: 'Provide a name or isActive' }])).toEqual({})
  })
})

describe('stateFromApiFailure', () => {
  const fail = (status: number, error: object) => stateFromApiFailure({ status, error: { code: 'X', message: 'm', ...error } }, { name: 'typed' })

  it('explains an unreachable server and keeps what was typed', () => {
    expect(fail(0, {})).toEqual({ error: expect.stringContaining('could not be reached'), values: { name: 'typed' } })
  })
  it('explains expired sessions and missing permissions', () => {
    expect(fail(401, {}).error).toContain('session has ended')
    expect(fail(403, {}).error).toContain('do not have permission')
  })
  it('maps validation details onto fields', () => {
    const state = fail(400, { details: [{ path: 'name', message: 'Department name is required' }] })
    expect(state.fieldErrors).toEqual({ name: 'Department name is required' })
    expect(state.error).toBeUndefined()
  })
  it('shows the message for a conflict, plus field details when given', () => {
    expect(fail(409, { message: 'A department with this name already exists' }).error).toBe('A department with this name already exists')
    const withFields = fail(409, { message: 'Another employee already has these details', details: [{ path: 'kraPin', message: 'Duplicate' }] })
    expect(withFields.fieldErrors).toEqual({ kraPin: 'Duplicate' })
    expect(withFields.error).toBe('Another employee already has these details')
  })
  it('never shows server internals for 5xx errors', () => {
    expect(fail(500, { message: 'db password is hunter2' }).error).toBe('Something went wrong on our side. Please try again.')
  })
})

describe('saved', () => {
  it('gives a fresh timestamp every time', () => {
    expect(typeof saved().ok).toBe('number')
  })
  it('can carry a message, and has none by default', () => {
    expect(saved('Done.').message).toBe('Done.')
    expect(saved()).not.toHaveProperty('message')
  })
})
