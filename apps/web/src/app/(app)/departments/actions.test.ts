import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
const revalidatePath = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/api', () => ({ apiRequest }))
vi.mock('next/cache', () => ({ revalidatePath }))

import { createDepartmentAction, renameDepartmentAction, setDepartmentActiveAction } from './actions'

const ID = '0199a000-0000-7000-8000-000000000001'
const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

beforeEach(() => {
  apiRequest.mockReset()
  revalidatePath.mockReset()
})

describe('createDepartmentAction', () => {
  it('trims the name, creates it and refreshes the list', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await createDepartmentAction({}, form({ name: '  Finance ' }))
    expect(apiRequest).toHaveBeenCalledWith('/departments', { method: 'POST', body: { name: 'Finance' } })
    expect(revalidatePath).toHaveBeenCalledWith('/departments')
    expect(state.ok).toBeTypeOf('number')
  })

  it('checks the name first and never calls the API with bad data', async () => {
    const state = await createDepartmentAction({}, form({ name: '   ' }))
    expect(apiRequest).not.toHaveBeenCalled()
    expect(state.fieldErrors).toEqual({ name: 'Department name is required' })
    expect(state.values).toEqual({ name: '   ' })
  })

  it('shows the API conflict and keeps what was typed', async () => {
    apiRequest.mockResolvedValue({ ok: false, status: 409, error: { code: 'CONFLICT', message: 'A department with this name already exists' } })
    const state = await createDepartmentAction({}, form({ name: 'finance' }))
    expect(state).toEqual({ error: 'A department with this name already exists', values: { name: 'finance' } })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('explains a refusal and an unreachable server in plain words', async () => {
    apiRequest.mockResolvedValueOnce({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'x' } })
    expect((await createDepartmentAction({}, form({ name: 'Ops' }))).error).toBe('You do not have permission to do this.')
    apiRequest.mockResolvedValueOnce({ ok: false, status: 0, error: { code: 'UNREACHABLE', message: 'x' } })
    expect((await createDepartmentAction({}, form({ name: 'Ops' }))).error).toContain('could not be reached')
  })
})

describe('renameDepartmentAction', () => {
  it('renames through PATCH and refreshes the list', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await renameDepartmentAction({}, form({ id: ID, name: ' Operations ' }))
    expect(apiRequest).toHaveBeenCalledWith(`/departments/${ID}`, { method: 'PATCH', body: { name: 'Operations' } })
    expect(revalidatePath).toHaveBeenCalledWith('/departments')
    expect(state.ok).toBeTypeOf('number')
  })

  it('refuses a missing or malformed id without calling the API', async () => {
    expect((await renameDepartmentAction({}, form({ id: 'nope', name: 'Ops' }))).error).toBe('This department could not be found.')
    expect((await renameDepartmentAction({}, form({ name: 'Ops' }))).error).toBe('This department could not be found.')
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('will not rename to nothing', async () => {
    const state = await renameDepartmentAction({}, form({ id: ID, name: '' }))
    expect(apiRequest).not.toHaveBeenCalled()
    expect(state.fieldErrors?.name).toBe('Department name is required')
  })

  it('reports a clash with another department', async () => {
    apiRequest.mockResolvedValue({ ok: false, status: 409, error: { code: 'CONFLICT', message: 'A department with this name already exists' } })
    const state = await renameDepartmentAction({}, form({ id: ID, name: 'Finance' }))
    expect(state.error).toBe('A department with this name already exists')
    expect(state.values).toEqual({ name: 'Finance' })
  })
})

describe('setDepartmentActiveAction', () => {
  it.each([['false', false], ['true', true]])('sends isActive=%s as a real boolean', async (value, expected) => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await setDepartmentActiveAction({}, form({ id: ID, isActive: value }))
    expect(apiRequest).toHaveBeenCalledWith(`/departments/${ID}`, { method: 'PATCH', body: { isActive: expected } })
  })

  it('treats anything other than "true" as deactivate, never as an error that reactivates', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await setDepartmentActiveAction({}, form({ id: ID, isActive: 'maybe' }))
    expect(apiRequest).toHaveBeenCalledWith(`/departments/${ID}`, { method: 'PATCH', body: { isActive: false } })
  })

  it('refuses a malformed id', async () => {
    expect((await setDepartmentActiveAction({}, form({ id: 'nope', isActive: 'true' }))).error).toBe('This department could not be found.')
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('shows API failures next to the row', async () => {
    apiRequest.mockResolvedValue({ ok: false, status: 404, error: { code: 'NOT_FOUND', message: 'Department not found' } })
    expect((await setDepartmentActiveAction({}, form({ id: ID, isActive: 'false' }))).error).toBe('Department not found')
  })
})
