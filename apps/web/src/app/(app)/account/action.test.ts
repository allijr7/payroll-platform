import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
const revalidatePath = vi.hoisted(() => vi.fn())
const setSessionToken = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/api', () => ({ apiRequest }))
vi.mock('../../../lib/session', () => ({ setSessionToken }))
vi.mock('next/cache', () => ({ revalidatePath }))

import { changePasswordAction } from './actions'

const OLD = 'old-password-123456'
const NEW = 'a-brand-new-password'
const form = (fields: Record<string, string> = {}) => {
  const data = new FormData()
  for (const [key, value] of Object.entries({ currentPassword: OLD, newPassword: NEW, confirmPassword: NEW, ...fields })) data.set(key, value)
  return data
}
const loginResponse = { ok: true, data: { accessToken: 'fresh-token', expiresInSeconds: 3600 } }

beforeEach(() => {
  apiRequest.mockReset()
  revalidatePath.mockReset()
  setSessionToken.mockReset()
})

describe('changePasswordAction', () => {
  it('sends only the two passwords, then swaps in the fresh login the API returns', async () => {
    apiRequest.mockResolvedValue(loginResponse)
    const state = await changePasswordAction({}, form())
    expect(apiRequest).toHaveBeenCalledWith('/auth/change-password', { method: 'POST', body: { currentPassword: OLD, newPassword: NEW } })
    expect(setSessionToken).toHaveBeenCalledWith('fresh-token', 3600)
    expect(revalidatePath).toHaveBeenCalledWith('/account')
    expect(state).toMatchObject({ ok: expect.any(Number), message: expect.stringContaining('password was changed') })
  })

  it('does not send the confirmation to the API', async () => {
    apiRequest.mockResolvedValue(loginResponse)
    await changePasswordAction({}, form())
    expect(apiRequest.mock.calls[0]![1].body).not.toHaveProperty('confirmPassword')
  })

  it('catches a mismatched confirmation before calling the API', async () => {
    const state = await changePasswordAction({}, form({ confirmPassword: NEW + 'x' }))
    expect(state.fieldErrors).toEqual({ confirmPassword: 'The two new passwords do not match' })
    expect(apiRequest).not.toHaveBeenCalled()
    expect(setSessionToken).not.toHaveBeenCalled()
  })

  it('shows one thing to fix at a time: a weak new password hides the mismatch message', async () => {
    const state = await changePasswordAction({}, form({ newPassword: 'short', confirmPassword: 'different' }))
    expect(state.fieldErrors).toEqual({ newPassword: 'Password must be at least 12 characters' })
  })

  it('refuses an unchanged password and missing fields without calling the API', async () => {
    expect((await changePasswordAction({}, form({ newPassword: OLD, confirmPassword: OLD }))).fieldErrors?.newPassword).toBe(
      'The new password must be different from the current one',
    )
    expect((await changePasswordAction({}, form({ currentPassword: '' }))).fieldErrors?.currentPassword).toBe('Current password is required')
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('puts the API\'s "current password is incorrect" next to that box and keeps the old login', async () => {
    apiRequest.mockResolvedValue({
      ok: false,
      status: 400,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'currentPassword', message: 'Current password is incorrect' }] },
    })
    const state = await changePasswordAction({}, form())
    expect(state.fieldErrors).toEqual({ currentPassword: 'Current password is incorrect' })
    expect(setSessionToken).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('explains an ended session and an outage in plain words, without touching the cookie', async () => {
    apiRequest.mockResolvedValueOnce({ ok: false, status: 401, error: { code: 'UNAUTHORIZED', message: 'x' } })
    expect((await changePasswordAction({}, form())).error).toContain('session has ended')
    apiRequest.mockResolvedValueOnce({ ok: false, status: 0, error: { code: 'UNREACHABLE', message: 'x' } })
    expect((await changePasswordAction({}, form())).error).toContain('could not be reached')
    expect(setSessionToken).not.toHaveBeenCalled()
  })

  it('never hands any password back to the browser, whatever happens', async () => {
    const outcomes = [
      loginResponse,
      { ok: false, status: 400, error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'currentPassword', message: 'Current password is incorrect' }] } },
      { ok: false, status: 401, error: { code: 'UNAUTHORIZED', message: 'x' } },
      { ok: false, status: 0, error: { code: 'UNREACHABLE', message: 'x' } },
      { ok: false, status: 500, error: { code: 'INTERNAL_ERROR', message: 'x' } },
    ]
    for (const outcome of outcomes) {
      apiRequest.mockResolvedValueOnce(outcome)
      const json = JSON.stringify(await changePasswordAction({}, form()))
      expect(json).not.toContain(OLD)
      expect(json).not.toContain(NEW)
    }
    const invalid = JSON.stringify(await changePasswordAction({}, form({ confirmPassword: 'nope-nope-nope' })))
    expect(invalid).not.toContain(OLD)
    expect(invalid).not.toContain(NEW)
  })
})