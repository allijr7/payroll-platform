import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
const revalidatePath = vi.hoisted(() => vi.fn())
vi.mock('../../../../lib/api', () => ({ apiRequest }))
vi.mock('next/cache', () => ({ revalidatePath }))

import { createPayItemAction, endPayItemAction, revisePayItemAction } from './pay-actions'

const EMPLOYEE = '0199a000-0000-7000-8000-000000000001'
const ITEM = '0199a000-0000-7000-8000-000000000002'
const form = (fields: Record<string, string | null>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) if (value !== null) data.set(key, value)
  return data
}
const add = (overrides: Record<string, string | null> = {}) =>
  form({ employeeId: EMPLOYEE, kind: 'ALLOWANCE', name: 'House allowance', amount: '15000', isTaxable: 'on', effectiveFrom: '2026-01-01', effectiveTo: '', ...overrides })
const change = (overrides: Record<string, string | null> = {}) => form({ employeeId: EMPLOYEE, itemId: ITEM, amount: '95000', effectiveFrom: '2026-07-01', ...overrides })
const endForm = (overrides: Record<string, string | null> = {}) => form({ employeeId: EMPLOYEE, itemId: ITEM, effectiveTo: '2026-12-31', ...overrides })

beforeEach(() => {
  apiRequest.mockReset()
  revalidatePath.mockReset()
})

describe('createPayItemAction', () => {
  it('sends the cleaned-up item, refreshes the employee page and says so', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await createPayItemAction({}, add({ amount: ' 15000.5 ' }))
    expect(apiRequest).toHaveBeenCalledWith(`/employees/${EMPLOYEE}/pay-items`, {
      method: 'POST',
      body: { kind: 'ALLOWANCE', name: 'House allowance', amount: '15000.50', isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null },
    })
    expect(revalidatePath).toHaveBeenCalledWith(`/employees/${EMPLOYEE}`)
    expect(state).toMatchObject({ ok: expect.any(Number), message: 'Pay item added.' })
  })

  it('reads an unticked "taxable" box as no', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await createPayItemAction({}, add({ isTaxable: null }))
    expect(apiRequest.mock.calls[0]![1].body.isTaxable).toBe(false)
  })

  it('gives basic salary its reserved name, whatever is typed', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await createPayItemAction({}, add({ kind: 'BASIC_SALARY', name: '' }))
    expect(apiRequest.mock.calls[0]![1].body).toMatchObject({ kind: 'BASIC_SALARY', name: 'Basic salary' })
  })

  it('catches mistakes before calling the API, keeps what was typed and the taxable choice', async () => {
    const state = await createPayItemAction({}, add({ amount: '1,000', name: '', isTaxable: null }))
    expect(state.fieldErrors).toMatchObject({ name: 'Give this item a name' })
    expect(Object.keys(state.fieldErrors ?? {}).sort()).toEqual(['amount', 'name'])
    expect(state.values).toMatchObject({ amount: '1,000', kind: 'ALLOWANCE', isTaxable: '' })
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('says "required" for a missing amount and refuses zero', async () => {
    expect((await createPayItemAction({}, add({ amount: '' }))).fieldErrors).toEqual({ amount: 'Amount is required' })
    expect((await createPayItemAction({}, add({ amount: '0' }))).fieldErrors).toEqual({ amount: 'Amount must be more than zero' })
  })

  it('shows the API\'s overlap message as a banner and keeps the typed values', async () => {
    apiRequest.mockResolvedValue({
      ok: false,
      status: 409,
      error: { code: 'CONFLICT', message: 'This overlaps the employee\'s existing "House allowance" (from 2026-01-01 (no end date)). To give it a new amount, use "Change amount"...' },
    })
    const state = await createPayItemAction({}, add())
    expect(state.error).toContain('Change amount')
    expect(state.values).toMatchObject({ name: 'House allowance', amount: '15000' })
  })

  it('refuses a bad employee id, and explains a refusal in plain words', async () => {
    expect((await createPayItemAction({}, add({ employeeId: 'nope' }))).error).toBe('This employee could not be found.')
    apiRequest.mockResolvedValueOnce({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: 'x' } })
    expect((await createPayItemAction({}, add())).error).toBe('You do not have permission to do this.')
  })
})

describe('revisePayItemAction', () => {
  it('sends the new amount and the day it starts, and refreshes the page', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    const state = await revisePayItemAction({}, change({ amount: ' 95000 ' }))
    expect(apiRequest).toHaveBeenCalledWith(`/employees/${EMPLOYEE}/pay-items/${ITEM}/revise`, {
      method: 'POST',
      body: { amount: '95000.00', effectiveFrom: '2026-07-01' },
    })
    expect(revalidatePath).toHaveBeenCalledWith(`/employees/${EMPLOYEE}`)
    expect(state.message).toBe('Amount changed.')
  })

  it('checks the form first', async () => {
    expect((await revisePayItemAction({}, change({ amount: '' }))).fieldErrors).toEqual({ amount: 'Amount is required' })
    expect((await revisePayItemAction({}, change({ effectiveFrom: '' }))).fieldErrors).toEqual({ effectiveFrom: 'Start date is required' })
    expect((await revisePayItemAction({}, change({ effectiveFrom: '01/07/2026' }))).fieldErrors).toEqual({ effectiveFrom: 'Use the format YYYY-MM-DD' })
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('puts the API\'s reasons next to the right box', async () => {
    apiRequest.mockResolvedValueOnce({
      ok: false, status: 400,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'amount', message: 'That is already the current amount' }] },
    })
    expect((await revisePayItemAction({}, change())).fieldErrors).toEqual({ amount: 'That is already the current amount' })
    apiRequest.mockResolvedValueOnce({ ok: false, status: 409, error: { code: 'CONFLICT', message: 'This item was just changed by someone else. Reload the page and look again.' } })
    expect((await revisePayItemAction({}, change())).error).toContain('someone else')
  })

  it('can only send an amount and a date, whatever else is in the request', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await revisePayItemAction({}, form({ employeeId: EMPLOYEE, itemId: ITEM, amount: '95000', effectiveFrom: '2026-07-01', name: 'Sneaky', kind: 'BASIC_SALARY', isTaxable: 'on' }))
    expect(Object.keys(apiRequest.mock.calls[0]![1].body).sort()).toEqual(['amount', 'effectiveFrom'])
  })

  it('refuses a malformed id', async () => {
    expect((await revisePayItemAction({}, change({ itemId: 'nope' }))).error).toBe('This pay item could not be found.')
    expect(apiRequest).not.toHaveBeenCalled()
  })
})

describe('endPayItemAction', () => {
  it('sends the end date, or null to remove it', async () => {
    apiRequest.mockResolvedValue({ ok: true, data: {} })
    await endPayItemAction({}, endForm())
    expect(apiRequest).toHaveBeenLastCalledWith(`/employees/${EMPLOYEE}/pay-items/${ITEM}`, { method: 'PATCH', body: { effectiveTo: '2026-12-31' } })
    const state = await endPayItemAction({}, endForm({ effectiveTo: '' }))
    expect(apiRequest).toHaveBeenLastCalledWith(`/employees/${EMPLOYEE}/pay-items/${ITEM}`, { method: 'PATCH', body: { effectiveTo: null } })
    expect(state.message).toBe('End date saved.')
  })

  it('rejects a badly formatted date without calling the API', async () => {
    expect((await endPayItemAction({}, endForm({ effectiveTo: '31/12/2026' }))).fieldErrors).toEqual({ effectiveTo: 'Use the format YYYY-MM-DD' })
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('shows the API\'s reasons next to the date box', async () => {
    apiRequest.mockResolvedValue({
      ok: false, status: 400,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: [{ path: 'effectiveTo', message: 'The end date cannot be before the item starts (2026-01-01)' }] },
    })
    expect((await endPayItemAction({}, endForm({ effectiveTo: '2025-12-31' }))).fieldErrors?.effectiveTo).toContain('cannot be before')
  })
})