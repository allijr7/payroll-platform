import { describe, expect, it } from 'vitest'
import { createPayItemSchema, endPayItemSchema, revisePayItemSchema } from '@payroll/validation'
import { CREATE_PAY_FIELDS, readPayValues, toCreatePayInput, toEndPayInput, toRevisePayInput } from './pay-form'

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

describe('readPayValues', () => {
  it('reads only the named fields, exactly as typed', () => {
    const values = readPayValues(form({ amount: ' 85000.5 ', role: 'ADMIN', organizationId: 'x' }), CREATE_PAY_FIELDS)
    expect(Object.keys(values)).toEqual([...CREATE_PAY_FIELDS])
    expect(values.amount).toBe(' 85000.5 ')
    expect(values.name).toBe('')
  })
})

describe('toCreatePayInput', () => {
  it('leaves blanks out, trims the rest and carries the taxable choice', () => {
    expect(toCreatePayInput({ kind: 'ALLOWANCE', name: ' House ', amount: ' 15000 ', effectiveFrom: '2026-01-01', effectiveTo: '' }, false)).toEqual({
      kind: 'ALLOWANCE', name: 'House', amount: '15000', effectiveFrom: '2026-01-01', isTaxable: false,
    })
  })

  it('works with the shared rules for each kind of item', () => {
    const basic = toCreatePayInput({ kind: 'BASIC_SALARY', name: '', amount: '85000.50', effectiveFrom: '2026-01-01', effectiveTo: '' }, true)
    expect(createPayItemSchema.parse(basic)).toMatchObject({ name: 'Basic salary', amount: '85000.50' })
    const noName = toCreatePayInput({ kind: 'ALLOWANCE', name: '', amount: '100', effectiveFrom: '2026-01-01', effectiveTo: '' }, true)
    expect(createPayItemSchema.safeParse(noName).success).toBe(false)
  })

  it('reports a missing amount as missing, not as badly formatted', () => {
    const result = createPayItemSchema.safeParse(toCreatePayInput({ kind: 'BASIC_SALARY', name: '', amount: '  ', effectiveFrom: '2026-01-01', effectiveTo: '' }, true))
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Amount is required')
  })
})

describe('toRevisePayInput', () => {
  it('keeps just the amount and the date, trimmed, blanks left out', () => {
    expect(toRevisePayInput({ amount: ' 95000 ', effectiveFrom: '2026-07-01', name: 'ignored' })).toEqual({ amount: '95000', effectiveFrom: '2026-07-01' })
    expect(toRevisePayInput({ amount: '', effectiveFrom: '' })).toEqual({})
    expect(revisePayItemSchema.safeParse(toRevisePayInput({ amount: '', effectiveFrom: '' })).success).toBe(false)
  })
})

describe('toEndPayInput', () => {
  it('turns a blank box into null so the end date is removed', () => {
    expect(toEndPayInput({ effectiveTo: '' })).toEqual({ effectiveTo: null })
    expect(toEndPayInput({ effectiveTo: ' 2026-12-31 ' })).toEqual({ effectiveTo: '2026-12-31' })
    expect(endPayItemSchema.safeParse(toEndPayInput({ effectiveTo: '' })).success).toBe(true)
  })
})