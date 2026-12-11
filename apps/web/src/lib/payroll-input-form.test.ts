import { describe, expect, it } from 'vitest'
import { createPayrollInputSchema, updatePayrollInputSchema } from '@payroll/validation'
import { CREATE_INPUT_FIELDS, readInputValues, toCreateInputBody, toUpdateInputBody } from './payroll-input-form'

const EMPLOYEE = '0199a000-0000-7000-8000-000000000001'
const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}
const values = (overrides: Record<string, string> = {}) => ({
  employeeId: EMPLOYEE, period: '2026-10', kind: 'BONUS', description: '', amount: '', quantity: '', overtimeRate: '', ...overrides,
})

describe('readInputValues', () => {
  it('reads only the named fields, exactly as typed', () => {
    const read = readInputValues(form({ amount: ' 100 ', role: 'ADMIN', organizationId: 'x' }), CREATE_INPUT_FIELDS)
    expect(Object.keys(read)).toEqual([...CREATE_INPUT_FIELDS])
    expect(read.amount).toBe(' 100 ')
  })
})

describe('toCreateInputBody', () => {
  it('leaves blanks out, trims, and carries the taxable choice', () => {
    expect(toCreateInputBody(values({ amount: ' 5000.5 ', description: '  Q3 ' }), true)).toEqual({
      employeeId: EMPLOYEE, period: '2026-10', kind: 'BONUS', description: 'Q3', amount: '5000.5', isTaxable: true,
    })
  })

  it('works with the shared rules for every shape of input', () => {
    const ok = (body: object) => createPayrollInputSchema.safeParse(body).success
    expect(ok(toCreateInputBody(values({ amount: '100' }), true))).toBe(true) // bonus
    expect(ok(toCreateInputBody(values({ kind: 'OVERTIME', quantity: '7.5', overtimeRate: 'NORMAL' }), true))).toBe(true) // overtime by hours
    expect(ok(toCreateInputBody(values({ kind: 'OVERTIME', amount: '2500' }), true))).toBe(true) // overtime as an amount
    expect(ok(toCreateInputBody(values({ kind: 'UNPAID_LEAVE', quantity: '2.5' }), false))).toBe(true) // unpaid leave
    expect(ok(toCreateInputBody(values({ kind: 'DEDUCTION', amount: '2000', description: 'Advance' }), false))).toBe(true)
    expect(ok(toCreateInputBody(values({ kind: 'DEDUCTION', amount: '2000' }), false))).toBe(false) // no description
  })

  it('reports a missing amount as missing, not as badly formatted', () => {
    const result = createPayrollInputSchema.safeParse(toCreateInputBody(values({ amount: '  ' }), true))
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Amount is required')
  })
})

describe('toUpdateInputBody', () => {
  it('leaves a blank amount alone, clears a blank description, and sends the taxable box only when shown', () => {
    expect(toUpdateInputBody({ amount: ' 150.5 ', description: ' Mileage ' }, { shown: true, checked: false })).toEqual({
      amount: '150.5', description: 'Mileage', isTaxable: false,
    })
    expect(toUpdateInputBody({ amount: '', description: '' }, { shown: false, checked: true })).toEqual({ description: null })
  })

  it('always satisfies the shared "something to change" rule', () => {
    expect(updatePayrollInputSchema.safeParse(toUpdateInputBody({ amount: '', description: '' }, { shown: false, checked: false })).success).toBe(true)
  })
})