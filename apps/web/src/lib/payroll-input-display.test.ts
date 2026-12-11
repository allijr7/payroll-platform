import { describe, expect, it } from 'vitest'
import type { PayrollInputDto } from '@payroll/contracts'
import { PAYROLL_INPUT_KINDS } from '@payroll/contracts'
import { INPUT_KIND_LABELS, OVERTIME_RATE_LABELS, describeInput, groupByEmployee, multiplierText, trimDecimals } from './payroll-input-display'

const input = (overrides: Partial<PayrollInputDto> = {}): PayrollInputDto => ({
  id: 'i1', employeeId: 'e1', employeeNumber: 'EMP-001', employeeName: 'Wanjiru Kamau', period: '2026-10',
  kind: 'BONUS', description: null, amount: '100.00', isTaxable: true, quantity: null, overtimeRate: null, ...overrides,
})

describe('labels', () => {
  it('has a label for every kind', () => {
    for (const kind of PAYROLL_INPUT_KINDS) expect(INPUT_KIND_LABELS[kind]).toBeTruthy()
  })
  it('writes the multipliers the way people say them', () => {
    expect(multiplierText('NORMAL')).toBe('1.5×')
    expect(multiplierText('REST_DAY')).toBe('2×')
    expect(OVERTIME_RATE_LABELS).toEqual({ NORMAL: 'Normal day (1.5×)', REST_DAY: 'Rest day or holiday (2×)' })
  })
})

describe('trimDecimals', () => {
  it.each([['7.50', '7.5'], ['10.00', '10'], ['2.25', '2.25'], ['300.00', '300'], ['100', '100'], ['0.50', '0.5']])('%s -> %s', (a, b) => {
    expect(trimDecimals(a)).toBe(b)
  })
})

describe('describeInput', () => {
  it('shows the hours and rate for overtime worked out from hours', () => {
    expect(describeInput(input({ kind: 'OVERTIME', quantity: '7.50', overtimeRate: 'NORMAL' }))).toBe('7.5 hours at 1.5×')
    expect(describeInput(input({ kind: 'OVERTIME', quantity: '10.00', overtimeRate: 'REST_DAY', description: 'Year-end stock take' }))).toBe(
      '10 hours at 2× · Year-end stock take',
    )
  })
  it('says "Fixed amount" for overtime typed as an amount', () => {
    expect(describeInput(input({ kind: 'OVERTIME' }))).toBe('Fixed amount')
  })
  it('shows the days for unpaid leave, singular and plural', () => {
    expect(describeInput(input({ kind: 'UNPAID_LEAVE', quantity: '1.00' }))).toBe('1 day')
    expect(describeInput(input({ kind: 'UNPAID_LEAVE', quantity: '2.50' }))).toBe('2.5 days')
  })
  it('shows the description alone for the other kinds, or nothing', () => {
    expect(describeInput(input({ kind: 'DEDUCTION', description: 'Advance' }))).toBe('Advance')
    expect(describeInput(input())).toBe('')
  })
})

describe('groupByEmployee', () => {
  it('gathers each person\'s inputs, keeps the order, and totals them exactly', () => {
    const groups = groupByEmployee([
      input({ id: 'a', amount: '0.10' }),
      input({ id: 'b', amount: '0.20' }),
      input({ id: 'c', employeeId: 'e2', employeeNumber: 'EMP-002', employeeName: 'Amina Hassan', kind: 'DEDUCTION', amount: '500.00', isTaxable: false }),
    ])
    expect(groups.map((g) => [g.employeeNumber, g.inputs.length])).toEqual([['EMP-001', 2], ['EMP-002', 1]])
    expect(groups[0]!.summary.earnings).toBe('0.30')
    expect(groups[1]!.summary).toMatchObject({ earnings: '0.00', deductions: '500.00' })
  })
  it('is empty for no inputs', () => {
    expect(groupByEmployee([])).toEqual([])
  })
})