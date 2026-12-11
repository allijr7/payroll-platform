import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
const revalidatePath = vi.hoisted(() => vi.fn())
const redirect = vi.hoisted(() =>
  vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
)
vi.mock('../../../../lib/api', () => ({ apiRequest }))
vi.mock('next/cache', () => ({ revalidatePath }))
vi.mock('next/navigation', () => ({ redirect }))

import { createEmployeeAction } from './actions'

const FIELDS = {
  employeeNumber: 'emp-001', firstName: 'Wanjiru', lastName: 'Kamau', nationalId: '31415926', kraPin: 'a012345678z',
  nssfNumber: '', shaNumber: '', dateOfBirth: '', email: '', phone: '0712 345 678', departmentId: '', jobTitle: 'Driver', hireDate: '2026-01-15',
}
const form = (overrides: Record<string, string> = {}) => {
  const data = new FormData()
  for (const [key, value] of Object.entries({ ...FIELDS, ...overrides })) data.set(key, value)
  return data
}

beforeEach(() => {
  apiRequest.mockReset()
  revalidatePath.mockReset()
  redirect.mockClear()
})

describe('createEmployeeAction', () => {
  it('sends cleaned-up data, refreshes the list and redirects with the new number', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: { employee: { employeeNumber: 'EMP-001' } } })
    await expect(createEmployeeAction({}, form())).rejects.toThrow('NEXT_REDIRECT:/employees?added=EMP-001')

    const [path, options] = apiRequest.mock.calls[0]!
    expect(path).toBe('/employees')
    expect(options.method).toBe('POST')
    // blank optional boxes are left out, the rest is normalised by the shared schema
    expect(options.body).toEqual({
      employeeNumber: 'EMP-001', firstName: 'Wanjiru', lastName: 'Kamau', nationalId: '31415926',
      kraPin: 'A012345678Z', phone: '+254712345678', jobTitle: 'Driver', hireDate: '2026-01-15',
    })
    expect(revalidatePath).toHaveBeenCalledWith('/employees')
  })

  it('checks the form first: no API call, errors on the right fields, typed values kept', async () => {
    const state = await createEmployeeAction({}, form({ kraPin: 'nope', phone: '123', firstName: '' }))
    expect(apiRequest).not.toHaveBeenCalled()
    expect(state.error).toBe('Please correct the highlighted fields.')
    expect(Object.keys(state.fieldErrors ?? {}).sort()).toEqual(['firstName', 'kraPin', 'phone'])
    expect(state.values).toMatchObject({ kraPin: 'nope', phone: '123', lastName: 'Kamau' })
  })

  it('maps duplicates reported by the API onto their fields', async () => {
    apiRequest.mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        code: 'CONFLICT',
        message: 'Another employee already has these details',
        details: [
          { path: 'employeeNumber', message: 'Another employee already has this employee number' },
          { path: 'kraPin', message: 'Another employee already has this KRA PIN' },
        ],
      },
    })
    const state = await createEmployeeAction({}, form())
    expect(state.fieldErrors).toEqual({
      employeeNumber: 'Another employee already has this employee number',
      kraPin: 'Another employee already has this KRA PIN',
    })
    expect(state.values?.nationalId).toBe('31415926')
    expect(redirect).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('shows a department the API rejects next to the department box', async () => {
    apiRequest.mockResolvedValue({
      ok: false,
      status: 400,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'departmentId', message: 'Department is no longer active' }] },
    })
    const state = await createEmployeeAction({}, form({ departmentId: '0199a000-0000-7000-8000-000000000001' }))
    expect(state.fieldErrors).toEqual({ departmentId: 'Department is no longer active' })
  })

  it('explains a refusal and an outage in plain words', async () => {
    apiRequest.mockResolvedValueOnce({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'x' } })
    expect((await createEmployeeAction({}, form())).error).toBe('You do not have permission to do this.')
    apiRequest.mockResolvedValueOnce({ ok: false, status: 0, error: { code: 'UNREACHABLE', message: 'x' } })
    expect((await createEmployeeAction({}, form())).error).toContain('could not be reached')
  })

  it('ignores extra fields such as a role or organization sneaked into the request', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: { employee: { employeeNumber: 'EMP-001' } } })
    await expect(createEmployeeAction({}, form({ organizationId: 'x', role: 'ADMIN', status: 'TERMINATED' }))).rejects.toThrow('NEXT_REDIRECT')
    const body = apiRequest.mock.calls[0]![1].body
    expect(body).not.toHaveProperty('organizationId')
    expect(body).not.toHaveProperty('role')
    expect(body).not.toHaveProperty('status')
  })
})
