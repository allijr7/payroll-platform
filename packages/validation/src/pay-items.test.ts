import { describe, expect, it } from 'vitest'
import { amountSchema, createPayItemSchema, endPayItemSchema, revisePayItemSchema } from './pay-items'

describe('amountSchema', () => {
  it.each([
    ['50000', '50000.00'],
    ['50000.5', '50000.50'],
    ['50000.50', '50000.50'],
    [' 007.25 ', '7.25'],
    [50000, '50000.00'],
    [50000.5, '50000.50'],
    [0.05, '0.05'],
    ['9999999999.99', '9999999999.99'],
  ])('accepts %j as %s', (input, expected) => {
    expect(amountSchema.parse(input)).toBe(expected)
  })

  it.each([
    ['', 'Enter an amount'],
    ['abc', 'Enter an amount'],
    ['-5', 'Enter an amount'],
    ['1,000', 'Enter an amount'],
    ['1.234', 'Enter an amount'],
    [0.1 + 0.2, 'Enter an amount'], // 0.30000000000000004: floating-point leftovers are refused, not rounded
    [1e21, 'Enter an amount'],
    ['10000000000', 'Enter an amount'],
    ['0', 'more than zero'],
    ['0.00', 'more than zero'],
    [0, 'more than zero'],
  ])('rejects %j', (input, message) => {
    const result = amountSchema.safeParse(input)
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.issues[0]?.message).toContain(message)
  })

  it('says it is required when missing', () => {
    const result = amountSchema.safeParse(undefined)
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Amount is required')
  })
})

const issues = (input: unknown) => {
  const result = createPayItemSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map((i) => [i.path[0], i.message])
}

describe('createPayItemSchema', () => {
  it('gives basic salary its reserved name, whatever was sent', () => {
    expect(createPayItemSchema.parse({ kind: 'BASIC_SALARY', amount: '85000', effectiveFrom: '2026-01-01' })).toEqual({
      kind: 'BASIC_SALARY', name: 'Basic salary', amount: '85000.00', isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null,
    })
    expect(createPayItemSchema.parse({ kind: 'BASIC_SALARY', name: 'Pay', amount: '85000', effectiveFrom: '2026-01-01' }).name).toBe('Basic salary')
  })

  it('treats allowances as taxable unless told otherwise, and deductions as never taxable', () => {
    const base = { name: 'House allowance', amount: '15000', effectiveFrom: '2026-01-01' }
    expect(createPayItemSchema.parse({ ...base, kind: 'ALLOWANCE' }).isTaxable).toBe(true)
    expect(createPayItemSchema.parse({ ...base, kind: 'ALLOWANCE', isTaxable: false }).isTaxable).toBe(false)
    expect(createPayItemSchema.parse({ ...base, kind: 'DEDUCTION' }).isTaxable).toBe(false)
    expect(createPayItemSchema.parse({ ...base, kind: 'DEDUCTION', isTaxable: true }).isTaxable).toBe(false)
  })

  it('trims names and keeps an optional end date', () => {
    const parsed = createPayItemSchema.parse({ kind: 'DEDUCTION', name: '  SACCO  ', amount: '2000', effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31' })
    expect(parsed).toMatchObject({ name: 'SACCO', effectiveTo: '2026-12-31' })
  })

  it('needs a name for allowances and deductions, and refuses the reserved one', () => {
    expect(issues({ kind: 'ALLOWANCE', amount: '100', effectiveFrom: '2026-01-01' })).toEqual([['name', 'Give this item a name']])
    expect(issues({ kind: 'ALLOWANCE', name: 'basic SALARY', amount: '100', effectiveFrom: '2026-01-01' })).toEqual([['name', '"Basic salary" is reserved for the basic salary']])
  })

  it('checks names and dates in plain words', () => {
    expect(issues({ kind: 'ALLOWANCE', name: '<script>', amount: '100', effectiveFrom: '2026-01-01' })[0]?.[1]).toContain('Name may only contain')
    expect(issues({ kind: 'ALLOWANCE', name: 'x'.repeat(61), amount: '100', effectiveFrom: '2026-01-01' })).toEqual([['name', 'Name is too long']])
    expect(issues({ kind: 'BASIC_SALARY', amount: '100', effectiveFrom: '15/01/2026' })).toEqual([['effectiveFrom', 'Use the format YYYY-MM-DD']])
    expect(issues({ kind: 'BASIC_SALARY', amount: '100', effectiveFrom: '2099-01-01' })[0]?.[1]).toBe('Start date must be between 1970 and two years from now')
    expect(issues({ kind: 'BASIC_SALARY', amount: '100', effectiveFrom: '2026-06-01', effectiveTo: '2026-05-31' })).toEqual([['effectiveTo', 'The end date cannot be before the start date']])
  })

  it('says what is missing when everything is', () => {
    expect(issues({})).toEqual([
      ['kind', 'Choose what kind of pay item this is'],
      ['amount', 'Amount is required'],
      ['effectiveFrom', 'Start date is required'],
    ])
  })

  it('accepts the amount as a JSON number as well as text', () => {
    expect(createPayItemSchema.parse({ kind: 'BASIC_SALARY', amount: 85000.5, effectiveFrom: '2026-01-01' }).amount).toBe('85000.50')
  })
})

describe('a form validates first and the API validates again', () => {
  // The web app runs the schema on what was typed, then sends the RESULT to the API, which runs the same
  // schema again. So the schema must accept its own output, nulls and filled-in names included.
  it.each([
    ['basic salary', { kind: 'BASIC_SALARY', amount: '85000.5', effectiveFrom: '2026-01-01' }],
    ['an allowance', { kind: 'ALLOWANCE', name: 'House', amount: 15000, effectiveFrom: '2026-01-01', isTaxable: false }],
    ['a deduction with an end date', { kind: 'DEDUCTION', name: 'SACCO', amount: '2000', effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31' }],
  ])('accepts its own output for %s', (_label, input) => {
    const once = createPayItemSchema.parse(input)
    expect(createPayItemSchema.parse(once)).toEqual(once)
  })

  it('treats a null end date like a missing one', () => {
    expect(createPayItemSchema.parse({ kind: 'BASIC_SALARY', amount: '1', effectiveFrom: '2026-01-01', effectiveTo: null }).effectiveTo).toBeNull()
  })

  it('does the same for a raise', () => {
    const once = revisePayItemSchema.parse({ amount: '95000', effectiveFrom: '2026-07-01' })
    expect(revisePayItemSchema.parse(once)).toEqual(once)
  })
})

describe('a form validates first and the API validates again', () => {
  // The web app runs the schema on what was typed, then sends the RESULT to the API, which runs the same
  // schema again. So the schema must accept its own output, nulls and filled-in names included.
  it.each([
    ['basic salary', { kind: 'BASIC_SALARY', amount: '85000.5', effectiveFrom: '2026-01-01' }],
    ['an allowance', { kind: 'ALLOWANCE', name: 'House', amount: 15000, effectiveFrom: '2026-01-01', isTaxable: false }],
    ['a deduction with an end date', { kind: 'DEDUCTION', name: 'SACCO', amount: '2000', effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31' }],
  ])('accepts its own output for %s', (_label, input) => {
    const once = createPayItemSchema.parse(input)
    expect(createPayItemSchema.parse(once)).toEqual(once)
  })

  it('treats a null end date like a missing one', () => {
    expect(createPayItemSchema.parse({ kind: 'BASIC_SALARY', amount: '1', effectiveFrom: '2026-01-01', effectiveTo: null }).effectiveTo).toBeNull()
  })

  it('does the same for a raise', () => {
    const once = revisePayItemSchema.parse({ amount: '95000', effectiveFrom: '2026-07-01' })
    expect(revisePayItemSchema.parse(once)).toEqual(once)
  })
})

describe('revisePayItemSchema', () => {
  it('needs a new amount and a day it starts', () => {
    expect(revisePayItemSchema.parse({ amount: '95000', effectiveFrom: '2026-07-01' })).toEqual({ amount: '95000.00', effectiveFrom: '2026-07-01' })
    expect(revisePayItemSchema.safeParse({ amount: '95000' }).success).toBe(false)
    expect(revisePayItemSchema.safeParse({ effectiveFrom: '2026-07-01' }).success).toBe(false)
  })
})

describe('endPayItemSchema', () => {
  it('takes an end date, or null to remove it', () => {
    expect(endPayItemSchema.parse({ effectiveTo: '2026-12-31' })).toEqual({ effectiveTo: '2026-12-31' })
    expect(endPayItemSchema.parse({ effectiveTo: null })).toEqual({ effectiveTo: null })
  })
  it('refuses a missing or badly formatted date, each with its own message', () => {
    const message = (input: unknown) => {
      const result = endPayItemSchema.safeParse(input)
      return result.success ? null : result.error.issues[0]?.message
    }
    expect(message({})).toBe('Give an end date, or null to remove it')
    expect(message({ effectiveTo: '31/12/2026' })).toBe('Use the format YYYY-MM-DD')
  })
})