import { describe, expect, it } from 'vitest'
import { PAYROLL_INPUT_KINDS, isEarningKind, isGrossReductionKind, summarizeInputs } from './payroll-inputs'

type Input = Parameters<typeof summarizeInputs>[0][number]
const input = (kind: Input['kind'], amount: string, isTaxable = true): Input => ({ kind, amount, isTaxable })

describe('what each kind does to pay', () => {
  it('puts every kind in exactly one of three groups', () => {
    for (const kind of PAYROLL_INPUT_KINDS) {
      const groups = [isEarningKind(kind), isGrossReductionKind(kind), kind === 'DEDUCTION']
      expect(groups.filter(Boolean)).toHaveLength(1)
    }
  })

  it('treats unpaid leave as a reduction of gross pay, not as an earning or a deduction', () => {
    expect(isEarningKind('UNPAID_LEAVE')).toBe(false)
    expect(isGrossReductionKind('UNPAID_LEAVE')).toBe(true)
    expect(isEarningKind('OVERTIME')).toBe(true)
    expect(isEarningKind('DEDUCTION')).toBe(false)
  })
})

describe('summarizeInputs', () => {
  it('keeps earnings, unpaid leave and deductions apart, and splits earnings into taxable and not', () => {
    const summary = summarizeInputs([
      input('OVERTIME', '3500.50'),
      input('BONUS', '10000.00'),
      input('COMMISSION', '2500.25'),
      input('EXTRA_EARNING', '1200.00', false),
      input('UNPAID_LEAVE', '3000.00', false),
      input('DEDUCTION', '2000.00', false),
      input('DEDUCTION', '500.10', false),
    ])
    expect(summary).toEqual({
      earnings: '17200.75',
      taxableEarnings: '16000.75',
      nonTaxableEarnings: '1200.00',
      grossReductions: '3000.00',
      deductions: '2500.10',
    })
  })

  it('is all zeros for nothing', () => {
    expect(summarizeInputs([])).toEqual({
      earnings: '0.00', taxableEarnings: '0.00', nonTaxableEarnings: '0.00', grossReductions: '0.00', deductions: '0.00',
    })
  })

  it('does not drift on awkward cents', () => {
    expect(summarizeInputs([input('BONUS', '0.10'), input('BONUS', '0.20')]).earnings).toBe('0.30')
  })

  it('never counts a deduction or unpaid leave as taxable earnings, whatever its flag says', () => {
    const summary = summarizeInputs([input('DEDUCTION', '100.00', true), input('UNPAID_LEAVE', '50.00', true)])
    expect(summary.taxableEarnings).toBe('0.00')
    expect(summary.earnings).toBe('0.00')
    expect(summary.deductions).toBe('100.00')
    expect(summary.grossReductions).toBe('50.00')
  })
})