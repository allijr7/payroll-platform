import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
const revalidatePath = vi.hoisted(() => vi.fn())
vi.mock('../../../../lib/api', () => ({ apiRequest }))
vi.mock('next/cache', () => ({ revalidatePath }))

import { createContractAction, updateContractAction } from './contract-actions'

const EMPLOYEE = '0199a000-0000-7000-8000-000000000001'
const CONTRACT = '0199a000-0000-7000-8000-000000000002'
const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}
const add = (overrides: Record<string, string> = {}) =>
  form({ employeeId: EMPLOYEE, contractType: 'FIXED_TERM', startDate: '2026-01-15', endDate: '2026-12-31', notes: '', ...overrides })
const edit = (overrides: Record<string, string> = {}) => form({ employeeId: EMPLOYEE, contractId: CONTRACT, endDate: '2026-12-31', notes: '', ...overrides })

beforeEach(() => {
  apiRequest.mockReset()
  revalidatePath.mockReset()
})

describe('createContractAction', () => {
  it('sends the cleaned-up contract, refreshes the employee page and says so', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await createContractAction({}, add({ notes: '  renewed ' }))
    expect(apiRequest).toHaveBeenCalledWith(`/employees/${EMPLOYEE}/contracts`, {
      method: 'POST',
      body: { contractType: 'FIXED_TERM', startDate: '2026-01-15', endDate: '2026-12-31', notes: 'renewed' },
    })
    expect(revalidatePath).toHaveBeenCalledWith(`/employees/${EMPLOYEE}`)
    expect(state).toMatchObject({ ok: expect.any(Number), message: 'Contract added.' })
  })

  it('leaves a blank end date out, which is right for a permanent contract', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await createContractAction({}, add({ contractType: 'PERMANENT', endDate: '' }))
    expect(apiRequest.mock.calls[0]![1].body).toEqual({ contractType: 'PERMANENT', startDate: '2026-01-15' })
  })

  it('catches mistakes before calling the API and keeps what was typed', async () => {
    const missingEnd = await createContractAction({}, add({ endDate: '' }))
    expect(missingEnd.fieldErrors).toEqual({ endDate: 'A fixed-term contract needs an end date' })
    expect(missingEnd.values).toMatchObject({ contractType: 'FIXED_TERM', startDate: '2026-01-15' })

    expect((await createContractAction({}, add({ startDate: '' }))).fieldErrors).toEqual({ startDate: 'Start date is required' })
    expect((await createContractAction({}, add({ startDate: '15/01/2026' }))).fieldErrors).toEqual({ startDate: 'Use the format YYYY-MM-DD' })
    expect((await createContractAction({}, add({ contractType: '' }))).fieldErrors).toEqual({ contractType: 'Choose a contract type' })
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('shows the API\'s overlap message as a banner and keeps the typed values', async () => {
    apiRequest.mockResolvedValue({
      ok: false,
      status: 409,
      error: { code: 'CONFLICT', message: "This overlaps the employee's permanent contract (from 2026-01-01 (no end date)). End that one first, or choose different dates." },
    })
    const state = await createContractAction({}, add())
    expect(state.error).toContain('End that one first')
    expect(state.values).toMatchObject({ startDate: '2026-01-15', endDate: '2026-12-31' })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('refuses a bad employee id, and explains refusals and outages in plain words', async () => {
    expect((await createContractAction({}, add({ employeeId: 'nope' }))).error).toBe('This employee could not be found.')
    apiRequest.mockResolvedValueOnce({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'x' } })
    expect((await createContractAction({}, add())).error).toBe('You do not have permission to do this.')
    apiRequest.mockResolvedValueOnce({ ok: false, status: 0, error: { code: 'UNREACHABLE', message: 'x' } })
    expect((await createContractAction({}, add())).error).toContain('could not be reached')
  })
})

describe('updateContractAction', () => {
  it('sends only the end date and notes, with blanks as null, and refreshes the page', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await updateContractAction({}, edit({ endDate: '', notes: ' ok ' }))
    expect(apiRequest).toHaveBeenCalledWith(`/employees/${EMPLOYEE}/contracts/${CONTRACT}`, { method: 'PATCH', body: { endDate: null, notes: 'ok' } })
    expect(revalidatePath).toHaveBeenCalledWith(`/employees/${EMPLOYEE}`)
    expect(state.message).toBe('Contract updated.')
  })

  it('cannot be used to change the type or the start date', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await updateContractAction({}, edit({ contractType: 'PERMANENT', startDate: '2020-01-01' }))
    expect(Object.keys(apiRequest.mock.calls[0]![1].body).sort()).toEqual(['endDate', 'notes'])
  })

  it('rejects a badly formatted end date without calling the API', async () => {
    const state = await updateContractAction({}, edit({ endDate: '31/12/2026' }))
    expect(state.fieldErrors).toEqual({ endDate: 'Use the format YYYY-MM-DD' })
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('puts the API\'s end-date rules next to the end-date box', async () => {
    apiRequest.mockResolvedValue({
      ok: false, status: 400,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'endDate', message: 'A fixed-term contract needs an end date' }] },
    })
    const state = await updateContractAction({}, edit({ endDate: '' }))
    expect(state.fieldErrors).toEqual({ endDate: 'A fixed-term contract needs an end date' })
  })

  it('refuses a missing or malformed id', async () => {
    expect((await updateContractAction({}, edit({ contractId: 'nope' }))).error).toBe('This contract could not be found.')
    expect((await updateContractAction({}, edit({ employeeId: '' }))).error).toBe('This contract could not be found.')
    expect(apiRequest).not.toHaveBeenCalled()
  })
})