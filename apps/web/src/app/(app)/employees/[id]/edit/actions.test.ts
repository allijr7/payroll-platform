import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
const revalidatePath = vi.hoisted(() => vi.fn())
const redirect = vi.hoisted(() =>
  vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
)
vi.mock('../../../../../lib/api', () => ({ apiRequest }))
vi.mock('next/cache', () => ({ revalidatePath }))
vi.mock('next/navigation', () => ({ redirect }))

import { updateEmployeeAction } from './actions'

const ID = '0199a000-0000-7000-8000-000000000001'
const CURRENT = {
  id: ID, employeeNumber: 'emp-001', firstName: 'Wanjiru', lastName: 'Kamau', nationalId: '31415926', kraPin: 'a012345678z',
  nssfNumber: '987654321', shaNumber: '', dateOfBirth: '1990-05-20', email: 'w@acme.co.ke', phone: '0712 345 678', departmentId: '',
  jobTitle: 'Driver', hireDate: '2026-01-15',
}
const form = (overrides: Record<string, string> = {}) => {
  const data = new FormData()
  for (const [key, value] of Object.entries({ ...CURRENT, ...overrides })) data.set(key, value)
  return data
}

beforeEach(() => {
  apiRequest.mockReset()
  revalidatePath.mockReset()
  redirect.mockClear()
})

describe('updateEmployeeAction', () => {
  it('sends every field, clears emptied optional boxes with null, and redirects to the detail page', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await expect(updateEmployeeAction({}, form({ jobTitle: 'Senior Driver', nssfNumber: '' }))).rejects.toThrow(`NEXT_REDIRECT:/employees/${ID}?saved=1`)

    const [path, options] = apiRequest.mock.calls[0]!
    expect(path).toBe(`/employees/${ID}`)
    expect(options.method).toBe('PATCH')
    expect(options.body).toEqual({
      employeeNumber: 'EMP-001', firstName: 'Wanjiru', lastName: 'Kamau', nationalId: '31415926', kraPin: 'A012345678Z',
      nssfNumber: null, shaNumber: null, dateOfBirth: '1990-05-20', email: 'w@acme.co.ke', phone: '+254712345678', departmentId: null,
      jobTitle: 'Senior Driver', hireDate: '2026-01-15',
    })
    expect(revalidatePath).toHaveBeenCalledWith('/employees')
    expect(revalidatePath).toHaveBeenCalledWith(`/employees/${ID}`)
  })

  it('says "<Label> is required" for every emptied required box, without calling the API', async () => {
    const state = await updateEmployeeAction({}, form({ firstName: '', nationalId: '  ', kraPin: '', hireDate: '', jobTitle: '' }))
    expect(apiRequest).not.toHaveBeenCalled()
    expect(state.error).toBe('Please correct the highlighted fields.')
    expect(state.fieldErrors).toEqual({
      firstName: 'First name is required',
      nationalId: 'ID number is required',
      kraPin: 'KRA PIN is required',
      hireDate: 'Hire date is required',
      jobTitle: 'Job title is required',
    })
    expect(state.values?.lastName).toBe('Kamau') // what was typed is kept
  })

  it('reports format mistakes on the right fields', async () => {
    const state = await updateEmployeeAction({}, form({ kraPin: 'nope', phone: '123', dateOfBirth: '2024-01-01' }))
    expect(Object.keys(state.fieldErrors ?? {}).sort()).toEqual(['dateOfBirth', 'kraPin', 'phone'])
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('refuses a missing or malformed id without calling the API', async () => {
    const data = form()
    data.set('id', 'nope')
    expect((await updateEmployeeAction({}, data)).error).toBe('This employee could not be found.')
    const noId = form()
    noId.delete('id')
    expect((await updateEmployeeAction({}, noId)).error).toBe('This employee could not be found.')
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('maps duplicates reported by the API onto their fields and keeps the typed values', async () => {
    apiRequest.mockResolvedValue({
      ok: false,
      status: 409,
      error: { code: 'CONFLICT', message: 'Another employee already has these details', details: [{ path: 'nationalId', message: 'Another employee already has this ID number' }] },
    })
    const state = await updateEmployeeAction({}, form({ nationalId: '27182818' }))
    expect(state.fieldErrors).toEqual({ nationalId: 'Another employee already has this ID number' })
    expect(state.values?.nationalId).toBe('27182818')
    expect(redirect).not.toHaveBeenCalled()
  })

  it('shows API refusals and a missing employee in plain words', async () => {
    apiRequest.mockResolvedValueOnce({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'x' } })
    expect((await updateEmployeeAction({}, form())).error).toBe('You do not have permission to do this.')
    apiRequest.mockResolvedValueOnce({ ok: false, status: 404, error: { code: 'NOT_FOUND', message: 'Employee not found' } })
    expect((await updateEmployeeAction({}, form())).error).toBe('Employee not found')
  })

  it('cannot be used to change status, role or organization', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await expect(updateEmployeeAction({}, form({ status: 'TERMINATED', terminationDate: '2026-09-30', role: 'ADMIN', organizationId: 'x' }))).rejects.toThrow('NEXT_REDIRECT')
    const body = apiRequest.mock.calls[0]![1].body
    for (const forbidden of ['status', 'terminationDate', 'role', 'organizationId']) expect(body).not.toHaveProperty(forbidden)
  })
})
