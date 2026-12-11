import { describe, expect, it } from 'vitest'
import { createPayrollInputSchema, listPayrollInputsQuerySchema, periodSchema, updatePayrollInputSchema } from './payroll-inputs'

const EMPLOYEE = '0199a000-0000-7000-8000-000000000001'
const valid = { employeeId: EMPLOYEE, period: '2026-10', kind: 'BONUS', amount: '5000.5' }

const issues = (input: unknown) => {
  const result = createPayrollInputSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map((i) => [i.path[0], i.message])
}

describe('periodSchema', () => {
  it('accepts a month, this year and a little ahead', () => {
    expect(periodSchema.parse('2026-10')).toBe('2026-10')
    expect(periodSchema.parse('2000-01')).toBe('2000-01')
  })
  it.each([
    ['2026-1', 'Use the format YYYY-MM'],
    ['2026-13', 'Use the format YYYY-MM'],
    ['October', 'Use the format YYYY-MM'],
    ['2026-10-01', 'Use the format YYYY-MM'],
    ['1999-12', 'Choose a month between'],
    ['2099-01', 'Choose a month between'],
  ])('rejects %j with ONE message', (input, message) => {
    const result = periodSchema.safeParse(input)
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues).toHaveLength(1)
      expect(result.error.issues[0]?.message).toContain(message)
    }
  })
  it('says it is needed when missing', () => {
    const result = periodSchema.safeParse(undefined)
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Choose a month')
  })
})

describe('createPayrollInputSchema: the ordinary kinds', () => {
  it('cleans up a normal bonus', () => {
    expect(createPayrollInputSchema.parse(valid)).toEqual({
      employeeId: EMPLOYEE, period: '2026-10', kind: 'BONUS', description: null, amount: '5000.50',
      quantity: null, overtimeRate: null, isTaxable: true,
    })
  })

  it('keeps a description, trimmed, and an explicit non-taxable choice', () => {
    const parsed = createPayrollInputSchema.parse({ ...valid, kind: 'EXTRA_EARNING', description: '  Mileage refund ', isTaxable: false })
    expect(parsed).toMatchObject({ description: 'Mileage refund', isTaxable: false })
  })

  it('never lets a deduction be taxable', () => {
    expect(createPayrollInputSchema.parse({ ...valid, kind: 'DEDUCTION', description: 'Advance', isTaxable: true }).isTaxable).toBe(false)
  })

  it('makes the person say what an extra earning or a deduction is for', () => {
    expect(issues({ ...valid, kind: 'EXTRA_EARNING' })).toEqual([['description', 'Say what this is for']])
    expect(issues({ ...valid, kind: 'DEDUCTION', description: '   ' })).toEqual([['description', 'Say what this is for']])
  })

  it('needs an amount, and refuses hours, days or a rate that do not belong', () => {
    expect(issues({ ...valid, amount: undefined })).toEqual([['amount', 'Amount is required']])
    expect(issues({ ...valid, quantity: '5' })).toEqual([['quantity', 'Only overtime and unpaid leave have hours or days']])
    expect(issues({ ...valid, overtimeRate: 'NORMAL' })).toEqual([['overtimeRate', 'Only overtime has a rate']])
  })

  it('says what is wrong in plain words', () => {
    expect(issues({})).toEqual([
      ['employeeId', 'Choose an employee'],
      ['period', 'Choose a month'],
      ['kind', 'Choose what kind of input this is'],
    ])
    expect(issues({ ...valid, amount: '0' })).toEqual([['amount', 'Amount must be more than zero']])
    expect(issues({ ...valid, amount: '12.345' })[0]?.[1]).toContain('Enter an amount')
    expect(issues({ ...valid, employeeId: 'someone' })).toEqual([['employeeId', 'Choose an employee']])
    expect(issues({ ...valid, description: 'x'.repeat(121) })).toEqual([['description', 'The description can be at most 120 characters']])
  })

  it('accepts the amount as text or as a JSON number, and refuses floating-point leftovers', () => {
    expect(createPayrollInputSchema.parse({ ...valid, amount: 5000.5 }).amount).toBe('5000.50')
    expect(createPayrollInputSchema.safeParse({ ...valid, amount: 0.1 + 0.2 }).success).toBe(false)
  })
})

describe('createPayrollInputSchema: overtime', () => {
  const overtime = { ...valid, kind: 'OVERTIME', amount: undefined }

  it('can be worked out from hours and a rate (the amount is left for the system to calculate)', () => {
    expect(createPayrollInputSchema.parse({ ...overtime, quantity: '7.5', overtimeRate: 'NORMAL' })).toMatchObject({
      kind: 'OVERTIME', amount: null, quantity: '7.50', overtimeRate: 'NORMAL', isTaxable: true,
    })
    expect(createPayrollInputSchema.parse({ ...overtime, quantity: 10, overtimeRate: 'REST_DAY' }).quantity).toBe('10.00')
  })

  it('can be a plain amount instead, with no hours', () => {
    expect(createPayrollInputSchema.parse({ ...overtime, amount: '2500' })).toMatchObject({ amount: '2500.00', quantity: null, overtimeRate: null })
  })

  it('needs one way or the other, and not both', () => {
    expect(issues(overtime)).toEqual([['quantity', 'Enter the hours worked, or an amount'], ['overtimeRate', 'Choose the overtime rate']])
    expect(issues({ ...overtime, quantity: '5' })).toEqual([['overtimeRate', 'Choose the overtime rate']])
    expect(issues({ ...overtime, overtimeRate: 'NORMAL' })).toEqual([['quantity', 'Enter the hours worked, or an amount']])
    expect(issues({ ...overtime, amount: '100', quantity: '5', overtimeRate: 'NORMAL' })).toEqual([['amount', 'Give either an amount, or hours and a rate: not both']])
  })

  it('limits the hours to something sensible and to 2 decimals', () => {
    expect(issues({ ...overtime, quantity: '0', overtimeRate: 'NORMAL' })).toEqual([['quantity', 'Hours must be more than 0 and at most 300']])
    expect(issues({ ...overtime, quantity: '300.01', overtimeRate: 'NORMAL' })).toEqual([['quantity', 'Hours must be more than 0 and at most 300']])
    expect(createPayrollInputSchema.safeParse({ ...overtime, quantity: '300', overtimeRate: 'NORMAL' }).success).toBe(true)
    expect(issues({ ...overtime, quantity: '7.555', overtimeRate: 'NORMAL' })[0]?.[1]).toContain('at most 2 decimals')
    expect(issues({ ...overtime, quantity: 'lots', overtimeRate: 'NORMAL' })[0]?.[1]).toContain('at most 2 decimals')
    expect(issues({ ...overtime, quantity: '5', overtimeRate: 'DOUBLE' })).toEqual([['overtimeRate', 'Choose the overtime rate']])
  })
})

describe('createPayrollInputSchema: unpaid leave', () => {
  const leave = { employeeId: EMPLOYEE, period: '2026-10', kind: 'UNPAID_LEAVE' }

  it('is worked out from the days, and is never taxable', () => {
    expect(createPayrollInputSchema.parse({ ...leave, quantity: '2.5', isTaxable: true })).toEqual({
      employeeId: EMPLOYEE, period: '2026-10', kind: 'UNPAID_LEAVE', description: null, amount: null,
      quantity: '2.50', overtimeRate: null, isTaxable: false,
    })
  })

  it.each(['0.5', '1', '2.5', '30', '31', 1.5])('accepts %s days', (days) => {
    expect(createPayrollInputSchema.safeParse({ ...leave, quantity: days }).success).toBe(true)
  })

  it.each([['0'], ['0.25'], ['1.3'], ['31.5'], ['32'], ['100']])('refuses %s days', (days) => {
    expect(issues({ ...leave, quantity: days })).toEqual([['quantity', 'Days must be whole or half days, from 0.5 to 31']])
  })

  it('needs the days, and refuses a typed amount or a rate', () => {
    expect(issues(leave)).toEqual([['quantity', 'Enter the number of days']])
    expect(issues({ ...leave, quantity: '2', amount: '100' })).toEqual([['amount', 'The amount is worked out from the days']])
    expect(issues({ ...leave, quantity: '2', overtimeRate: 'NORMAL' })).toEqual([['overtimeRate', 'Only overtime has a rate']])
  })
})

// The web app validates a form first and sends the RESULT to the API, which validates it again
describe('a form validates first and the API validates again', () => {
  it.each([
    ['a bonus', valid],
    ['an extra earning', { ...valid, kind: 'EXTRA_EARNING', description: 'Refund', isTaxable: false }],
    ['a deduction', { ...valid, kind: 'DEDUCTION', description: 'Advance', amount: 2000 }],
    ['overtime from hours', { employeeId: EMPLOYEE, period: '2026-10', kind: 'OVERTIME', quantity: '7.5', overtimeRate: 'REST_DAY' }],
    ['overtime as an amount', { employeeId: EMPLOYEE, period: '2026-10', kind: 'OVERTIME', amount: '2500' }],
    ['unpaid leave', { employeeId: EMPLOYEE, period: '2026-10', kind: 'UNPAID_LEAVE', quantity: '2.5' }],
  ])('accepts its own output for %s', (_label, input) => {
    const once = createPayrollInputSchema.parse(input)
    expect(createPayrollInputSchema.parse(once)).toEqual(once)
  })
})

describe('updatePayrollInputSchema', () => {
  it('needs something to change', () => {
    expect(updatePayrollInputSchema.safeParse({}).success).toBe(false)
    expect(updatePayrollInputSchema.safeParse({ amount: '100' }).success).toBe(true)
    expect(updatePayrollInputSchema.safeParse({ description: null }).success).toBe(true)
    expect(updatePayrollInputSchema.safeParse({ isTaxable: false }).success).toBe(true)
  })

  it('normalises the amount and cannot change the employee, month, kind, hours or days: they are simply not read', () => {
    expect(updatePayrollInputSchema.parse({ amount: 7, employeeId: EMPLOYEE, period: '2020-01', kind: 'BONUS', quantity: '3' })).toEqual({ amount: '7.00' })
  })

  it('accepts its own output', () => {
    const once = updatePayrollInputSchema.parse({ amount: '12.5', description: null, isTaxable: true })
    expect(updatePayrollInputSchema.parse(once)).toEqual(once)
  })
})

describe('listPayrollInputsQuerySchema', () => {
  it('needs a month and optionally an employee', () => {
    expect(listPayrollInputsQuerySchema.parse({ period: '2026-10' })).toEqual({ period: '2026-10' })
    expect(listPayrollInputsQuerySchema.parse({ period: '2026-10', employeeId: EMPLOYEE }).employeeId).toBe(EMPLOYEE)
    expect(listPayrollInputsQuerySchema.safeParse({}).success).toBe(false)
    expect(listPayrollInputsQuerySchema.safeParse({ period: '2026-10', employeeId: 'x' }).success).toBe(false)
  })
})