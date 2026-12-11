import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
const revalidatePath = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/api', () => ({ apiRequest }))
vi.mock('next/cache', () => ({ revalidatePath }))

import { changeRoleAction, createUserAction, setUserActiveAction } from './actions'

const PASSWORD = 'correct-horse-battery'
const form = (fields: Record<string, string> = {}) => {
  const data = new FormData()
  for (const [key, value] of Object.entries({ email: 'Hr@Acme.co.ke', role: 'HR_OFFICER', password: PASSWORD, ...fields })) data.set(key, value)
  return data
}

beforeEach(() => {
  apiRequest.mockReset()
  revalidatePath.mockReset()
})

describe('createUserAction', () => {
  it('creates the user with a cleaned-up email, refreshes the list and says who can now sign in', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await createUserAction({}, form())
    expect(apiRequest).toHaveBeenCalledWith('/users', { method: 'POST', body: { email: 'hr@acme.co.ke', role: 'HR_OFFICER', password: PASSWORD } })
    expect(revalidatePath).toHaveBeenCalledWith('/users')
    expect(state).toMatchObject({ ok: expect.any(Number), message: 'hr@acme.co.ke can now sign in.' })
  })

  it('checks the form first: weak password, bad email and unknown role never reach the API', async () => {
    expect((await createUserAction({}, form({ password: 'short' }))).fieldErrors).toEqual({ password: 'Password must be at least 12 characters' })
    expect((await createUserAction({}, form({ email: 'not-an-email' }))).fieldErrors).toEqual({ email: 'Enter a valid email address' })
    expect((await createUserAction({}, form({ role: 'SUPERUSER' }))).fieldErrors).toHaveProperty('role')
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('rejects a password longer than bcrypt can use', async () => {
    const state = await createUserAction({}, form({ password: 'a'.repeat(80) }))
    expect(state.fieldErrors?.password).toBe('Password must be at most 72 bytes')
  })

  it('puts "email already exists" next to the email box and keeps what was typed (but not the password)', async () => {
    apiRequest.mockResolvedValue({ ok: false, status: 409, error: { code: 'CONFLICT', message: 'A user with this email already exists' } })
    const state = await createUserAction({}, form())
    expect(state.fieldErrors).toEqual({ email: 'A user with this email already exists' })
    expect(state.values).toEqual({ email: 'Hr@Acme.co.ke', role: 'HR_OFFICER' })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('explains a refusal and an outage in plain words', async () => {
    apiRequest.mockResolvedValueOnce({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'x' } })
    expect((await createUserAction({}, form())).error).toBe('You do not have permission to do this.')
    apiRequest.mockResolvedValueOnce({ ok: false, status: 0, error: { code: 'UNREACHABLE', message: 'x' } })
    expect((await createUserAction({}, form())).error).toContain('could not be reached')
  })

  it('never hands the password back to the browser, whatever happens', async () => {
    const outcomes = [
      { ok: true, data: {} },
      { ok: false, status: 409, error: { code: 'CONFLICT', message: 'A user with this email already exists' } },
      { ok: false, status: 400, error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'role', message: 'bad' }] } },
      { ok: false, status: 0, error: { code: 'UNREACHABLE', message: 'x' } },
      { ok: false, status: 500, error: { code: 'INTERNAL_ERROR', message: 'x' } },
    ]
    for (const outcome of outcomes) {
      apiRequest.mockResolvedValueOnce(outcome)
      expect(JSON.stringify(await createUserAction({}, form()))).not.toContain(PASSWORD)
    }
    expect(JSON.stringify(await createUserAction({}, form({ email: 'bad' })))).not.toContain(PASSWORD)
  })
})

const ID = '0199a000-0000-7000-8000-000000000001'
const idForm = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries({ id: ID, ...fields })) data.set(key, value)
  return data
}

describe('changeRoleAction', () => {
  it('changes the role through PATCH and refreshes the list', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await changeRoleAction({}, idForm({ role: 'APPROVER' }))
    expect(apiRequest).toHaveBeenCalledWith(`/users/${ID}`, { method: 'PATCH', body: { role: 'APPROVER' } })
    expect(revalidatePath).toHaveBeenCalledWith('/users')
    expect(state.ok).toBeTypeOf('number')
  })

  it('refuses an unknown or missing role and a malformed id, without calling the API', async () => {
    expect((await changeRoleAction({}, idForm({ role: 'SUPERUSER' }))).fieldErrors).toEqual({ role: 'Choose a role' })
    expect((await changeRoleAction({}, idForm({}))).fieldErrors).toEqual({ role: 'Choose a role' })
    expect((await changeRoleAction({}, idForm({ id: 'nope', role: 'ADMIN' }))).error).toBe('This user could not be found.')
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('can only ever send a role: extra fields in the request are ignored', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await changeRoleAction({}, idForm({ role: 'HR_OFFICER', isActive: 'false', email: 'x@y.z', organizationId: 'x' }))
    expect(apiRequest.mock.calls[0]![1].body).toEqual({ role: 'HR_OFFICER' })
  })

  it('explains the API refusing (for example changing your own role) in plain words', async () => {
    apiRequest.mockResolvedValueOnce({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'You cannot change your own role or active status' } })
    expect((await changeRoleAction({}, idForm({ role: 'EMPLOYEE' }))).error).toBe('You do not have permission to do this.')
    apiRequest.mockResolvedValueOnce({ ok: false, status: 404, error: { code: 'NOT_FOUND', message: 'User not found' } })
    expect((await changeRoleAction({}, idForm({ role: 'EMPLOYEE' }))).error).toBe('User not found')
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})

describe('setUserActiveAction', () => {
  it.each([['false', false], ['true', true]])('sends isActive=%s as a real boolean', async (value, expected) => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await setUserActiveAction({}, idForm({ isActive: value }))
    expect(apiRequest).toHaveBeenCalledWith(`/users/${ID}`, { method: 'PATCH', body: { isActive: expected } })
    expect(revalidatePath).toHaveBeenCalledWith('/users')
  })

  it('treats anything other than "true" as deactivate rather than guessing', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await setUserActiveAction({}, idForm({ isActive: 'maybe' }))
    expect(apiRequest.mock.calls[0]![1].body).toEqual({ isActive: false })
  })

  it('only ever sends isActive, whatever else is in the request', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await setUserActiveAction({}, idForm({ isActive: 'true', role: 'ADMIN' }))
    expect(apiRequest.mock.calls[0]![1].body).toEqual({ isActive: true })
  })

  it('refuses a malformed id and shows API failures', async () => {
    expect((await setUserActiveAction({}, idForm({ id: 'nope', isActive: 'false' }))).error).toBe('This user could not be found.')
    expect(apiRequest).not.toHaveBeenCalled()
    apiRequest.mockResolvedValue({ ok: false, status: 0, error: { code: 'UNREACHABLE', message: 'x' } })
    expect((await setUserActiveAction({}, idForm({ isActive: 'false' }))).error).toContain('could not be reached')
  })
})