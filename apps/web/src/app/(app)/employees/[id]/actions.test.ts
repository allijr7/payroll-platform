import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
const revalidatePath = vi.hoisted(() => vi.fn())
vi.mock('../../../../lib/api', () => ({ apiRequest }))
vi.mock('next/cache', () => ({ revalidatePath }))

import { changeStatusAction, linkLoginAction, unlinkLoginAction } from './actions'

const ID = '0199a000-0000-7000-8000-000000000001'
const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries({ id: ID, ...fields })) data.set(key, value)
  return data
}

beforeEach(() => {
  apiRequest.mockReset()
  revalidatePath.mockReset()
})

describe('changeStatusAction', () => {
  it('puts someone on leave and clears any termination date', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await changeStatusAction({}, form({ status: 'ON_LEAVE' }))
    expect(apiRequest).toHaveBeenCalledWith(`/employees/${ID}`, { method: 'PATCH', body: { status: 'ON_LEAVE', terminationDate: null } })
    expect(state.ok).toBeTypeOf('number')
    expect(revalidatePath).toHaveBeenCalledWith('/employees')
    expect(revalidatePath).toHaveBeenCalledWith(`/employees/${ID}`)
  })

  it('terminates with the chosen date', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await changeStatusAction({}, form({ status: 'TERMINATED', terminationDate: '2026-09-30' }))
    expect(apiRequest).toHaveBeenCalledWith(`/employees/${ID}`, { method: 'PATCH', body: { status: 'TERMINATED', terminationDate: '2026-09-30' } })
  })

  it('reinstates by sending ACTIVE with the date cleared', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await changeStatusAction({}, form({ status: 'ACTIVE' }))
    expect(apiRequest.mock.calls[0]![1].body).toEqual({ status: 'ACTIVE', terminationDate: null })
  })

  it('asks for a date before terminating, without calling the API', async () => {
    const state = await changeStatusAction({}, form({ status: 'TERMINATED', terminationDate: '  ' }))
    expect(apiRequest).not.toHaveBeenCalled()
    expect(state.fieldErrors).toEqual({ terminationDate: 'Termination date is required' })
  })

  it('rejects a malformed date without calling the API', async () => {
    const state = await changeStatusAction({}, form({ status: 'TERMINATED', terminationDate: '30/09/2026' }))
    expect(apiRequest).not.toHaveBeenCalled()
    expect(state.fieldErrors?.terminationDate).toBe('Use the format YYYY-MM-DD')
    expect(state.values).toEqual({ terminationDate: '30/09/2026' })
  })

  it('shows the API rule about the hire date next to the date box', async () => {
    apiRequest.mockResolvedValue({
      ok: false,
      status: 400,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'terminationDate', message: 'Termination date cannot be before the hire date' }] },
    })
    const state = await changeStatusAction({}, form({ status: 'TERMINATED', terminationDate: '2020-01-01' }))
    expect(state.fieldErrors).toEqual({ terminationDate: 'Termination date cannot be before the hire date' })
    expect(state.values).toEqual({ terminationDate: '2020-01-01' })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('refuses a bad id or an unknown status without calling the API', async () => {
    expect((await changeStatusAction({}, form({ id: 'nope', status: 'ACTIVE' }))).error).toBe('This employee could not be found.')
    expect((await changeStatusAction({}, form({ status: 'FIRED' }))).error).toBe('That is not a valid status.')
    expect((await changeStatusAction({}, form({}))).error).toBe('That is not a valid status.')
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('explains a refusal and an outage in plain words', async () => {
    apiRequest.mockResolvedValueOnce({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'x' } })
    expect((await changeStatusAction({}, form({ status: 'ON_LEAVE' }))).error).toBe('You do not have permission to do this.')
    apiRequest.mockResolvedValueOnce({ ok: false, status: 0, error: { code: 'UNREACHABLE', message: 'x' } })
    expect((await changeStatusAction({}, form({ status: 'ON_LEAVE' }))).error).toContain('could not be reached')
  })

  it('cannot be used to change anything except status and termination date', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await changeStatusAction({}, form({ status: 'ON_LEAVE', jobTitle: 'CEO', kraPin: 'A000000000Z', organizationId: 'x', role: 'ADMIN' }))
    expect(Object.keys(apiRequest.mock.calls[0]![1].body).sort()).toEqual(['status', 'terminationDate'])
  })
})

const USER = '0199a000-0000-7000-8000-000000000002'

describe('linkLoginAction', () => {
  it('links the chosen user to the employee and refreshes the page', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await linkLoginAction({}, form({ userId: USER }))
    expect(apiRequest).toHaveBeenCalledWith(`/employees/${ID}/login`, { method: 'PUT', body: { userId: USER } })
    expect(revalidatePath).toHaveBeenCalledWith(`/employees/${ID}`)
    expect(state.ok).toBeTypeOf('number')
  })

  it('asks for a choice before calling the API', async () => {
    const state = await linkLoginAction({}, form({ userId: '' }))
    expect(apiRequest).not.toHaveBeenCalled()
    expect(state.fieldErrors).toEqual({ userId: 'Choose a user account to link' })
  })

  it('refuses a malformed user id or employee id without calling the API', async () => {
    expect((await linkLoginAction({}, form({ userId: 'someone' }))).fieldErrors?.userId).toBe('That is not a valid user account')
    expect((await linkLoginAction({}, form({ id: 'nope', userId: USER }))).error).toBe('This employee could not be found.')
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('shows the API reasons next to the choice or as a message', async () => {
    apiRequest.mockResolvedValueOnce({
      ok: false, status: 400,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'userId', message: 'User does not exist in your organization' }] },
    })
    expect((await linkLoginAction({}, form({ userId: USER }))).fieldErrors).toEqual({ userId: 'User does not exist in your organization' })

    apiRequest.mockResolvedValueOnce({ ok: false, status: 409, error: { code: 'CONFLICT', message: 'This login is already linked to another employee' } })
    expect((await linkLoginAction({}, form({ userId: USER }))).error).toBe('This login is already linked to another employee')

    apiRequest.mockResolvedValueOnce({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'x' } })
    expect((await linkLoginAction({}, form({ userId: USER }))).error).toBe('You do not have permission to do this.')
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})

describe('unlinkLoginAction', () => {
  it('removes the link and refreshes the page', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await unlinkLoginAction({}, form({}))
    expect(apiRequest).toHaveBeenCalledWith(`/employees/${ID}/login`, { method: 'DELETE' })
    expect(revalidatePath).toHaveBeenCalledWith(`/employees/${ID}`)
    expect(state.ok).toBeTypeOf('number')
  })

  it('refuses a malformed employee id and explains a refusal', async () => {
    expect((await unlinkLoginAction({}, form({ id: 'nope' }))).error).toBe('This employee could not be found.')
    expect(apiRequest).not.toHaveBeenCalled()
    apiRequest.mockResolvedValue({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'x' } })
    expect((await unlinkLoginAction({}, form({}))).error).toBe('You do not have permission to do this.')
  })
})
