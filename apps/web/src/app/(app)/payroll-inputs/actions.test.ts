import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
const revalidatePath = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/api', () => ({ apiRequest }))
vi.mock('next/cache', () => ({ revalidatePath }))

import { createPayrollInputAction, deletePayrollInputAction, updatePayrollInputAction } from './actions'

const EMPLOYEE = '0199a000-0000-7000-8000-000000000001'
const INPUT = '0199a000-0000-7000-8000-000000000002'
const form = (fields: Record<string, string | null>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) if (value !== null) data.set(key, value)
  return data
}
const add = (overrides: Record<string, string | null> = {}) =>
  form({ employeeId: EMPLOYEE, period: '2026-10', kind: 'BONUS', description: '', amount: '5000.5', quantity: '', overtimeRate: '', isTaxable: 'on', ...overrides })
const edit = (overrides: Record<string, string | null> = {}) => form({ id: INPUT, amount: '150', description: 'Mileage', taxableShown: '1', isTaxable: 'on', ...overrides })

beforeEach(() => {
  apiRequest.mockReset()
  revalidatePath.mockReset()
})

describe('createPayrollInputAction', () => {
  it('sends the cleaned-up input, refreshes the page and says so', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await createPayrollInputAction({}, add())
    expect(apiRequest).toHaveBeenCalledWith('/payroll-inputs', {
      method: 'POST',
      body: { employeeId: EMPLOYEE, period: '2026-10', kind: 'BONUS', description: null, amount: '5000.50', quantity: null, overtimeRate: null, isTaxable: true },
    })
    expect(revalidatePath).toHaveBeenCalledWith('/payroll-inputs')
    expect(state).toMatchObject({ ok: expect.any(Number), message: 'Input added.' })
  })

  it('sends overtime hours and a rate with no amount, so the API works it out', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await createPayrollInputAction({}, add({ kind: 'OVERTIME', amount: '', quantity: '7.5', overtimeRate: 'NORMAL' }))
    expect(apiRequest.mock.calls[0]![1].body).toMatchObject({ kind: 'OVERTIME', amount: null, quantity: '7.50', overtimeRate: 'NORMAL' })
  })

  it('sends unpaid leave as days only, never taxable', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await createPayrollInputAction({}, add({ kind: 'UNPAID_LEAVE', amount: '', quantity: '2.5', isTaxable: null }))
    expect(apiRequest.mock.calls[0]![1].body).toMatchObject({ kind: 'UNPAID_LEAVE', amount: null, quantity: '2.50', isTaxable: false })
  })

  it('reads an unticked "taxable" box as no', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await createPayrollInputAction({}, add({ isTaxable: null }))
    expect(apiRequest.mock.calls[0]![1].body.isTaxable).toBe(false)
  })

  it('catches mistakes before calling the API, keeping what was typed and the tick', async () => {
    const missing = await createPayrollInputAction({}, add({ amount: '', isTaxable: null }))
    expect(missing.fieldErrors).toEqual({ amount: 'Amount is required' })
    expect(missing.values).toMatchObject({ kind: 'BONUS', period: '2026-10', isTaxable: '' })

    expect((await createPayrollInputAction({}, add({ kind: 'DEDUCTION' }))).fieldErrors).toEqual({ description: 'Say what this is for' })
    expect((await createPayrollInputAction({}, add({ kind: 'OVERTIME', amount: '', quantity: '5' }))).fieldErrors).toEqual({ overtimeRate: 'Choose the overtime rate' })
    expect((await createPayrollInputAction({}, add({ kind: 'UNPAID_LEAVE', amount: '', quantity: '2.3' }))).fieldErrors).toEqual({
      quantity: 'Days must be whole or half days, from 0.5 to 31',
    })
    expect((await createPayrollInputAction({}, add({ employeeId: '' }))).fieldErrors).toEqual({ employeeId: 'Choose an employee' })
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('shows the API\'s reasons next to the right box, or as a banner', async () => {
    apiRequest.mockResolvedValueOnce({
      ok: false, status: 400,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'period', message: 'Wanjiru Kamau was hired on 2026-01-15, after 2025-12' }] },
    })
    expect((await createPayrollInputAction({}, add({ period: '2025-12' }))).fieldErrors).toEqual({ period: 'Wanjiru Kamau was hired on 2026-01-15, after 2025-12' })

    apiRequest.mockResolvedValueOnce({ ok: false, status: 404, error: { code: 'NOT_FOUND', message: 'Employee not found' } })
    expect((await createPayrollInputAction({}, add())).error).toBe('Employee not found')
    apiRequest.mockResolvedValueOnce({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'x' } })
    expect((await createPayrollInputAction({}, add())).error).toBe('You do not have permission to do this.')
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('cannot be used to smuggle in other fields', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await createPayrollInputAction({}, add({ organizationId: 'x', role: 'ADMIN', id: 'y' }))
    expect(Object.keys(apiRequest.mock.calls[0]![1].body).sort()).toEqual(
      ['amount', 'description', 'employeeId', 'isTaxable', 'kind', 'overtimeRate', 'period', 'quantity'],
    )
  })
})

describe('updatePayrollInputAction', () => {
  it('sends the corrections, with a blank description as null, and refreshes the page', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await updatePayrollInputAction({}, edit({ amount: ' 150.5 ', description: '' }))
    expect(apiRequest).toHaveBeenCalledWith(`/payroll-inputs/${INPUT}`, { method: 'PATCH', body: { amount: '150.50', description: null, isTaxable: true } })
    expect(revalidatePath).toHaveBeenCalledWith('/payroll-inputs')
    expect(state.message).toBe('Input updated.')
  })

  it('leaves the amount alone when its box is empty, and sends the taxable box only if it was shown', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await updatePayrollInputAction({}, edit({ amount: '', taxableShown: null, isTaxable: null }))
    expect(apiRequest.mock.calls[0]![1].body).toEqual({ description: 'Mileage' })
  })

  it('rejects a bad amount before calling the API', async () => {
    const state = await updatePayrollInputAction({}, edit({ amount: '1,000' }))
    expect(state.fieldErrors?.amount).toContain('Enter an amount')
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('shows the API\'s rules next to the right box', async () => {
    apiRequest.mockResolvedValue({
      ok: false, status: 400,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'description', message: 'Say what this is for' }] },
    })
    expect((await updatePayrollInputAction({}, edit({ description: '' }))).fieldErrors).toEqual({ description: 'Say what this is for' })
  })

  it('refuses a malformed id', async () => {
    expect((await updatePayrollInputAction({}, edit({ id: 'nope' }))).error).toBe('This input could not be found.')
    expect(apiRequest).not.toHaveBeenCalled()
  })
})

describe('deletePayrollInputAction', () => {
  it('deletes and refreshes the page', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: null })
    const state = await deletePayrollInputAction({}, form({ id: INPUT }))
    expect(apiRequest).toHaveBeenCalledWith(`/payroll-inputs/${INPUT}`, { method: 'DELETE' })
    expect(revalidatePath).toHaveBeenCalledWith('/payroll-inputs')
    expect(state.message).toBe('Input deleted.')
  })

  it('refuses a malformed id, and explains an API refusal', async () => {
    expect((await deletePayrollInputAction({}, form({ id: 'nope' }))).error).toBe('This input could not be found.')
    apiRequest.mockResolvedValue({ ok: false, status: 404, error: { code: 'NOT_FOUND', message: 'Payroll input not found' } })
    expect((await deletePayrollInputAction({}, form({ id: INPUT }))).error).toBe('Payroll input not found')
  })
})