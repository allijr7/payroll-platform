import { describe, expect, it } from 'vitest'
import { calculatePayroll, type EngineInput, type PayrollCalculationInput } from './payroll-engine'

type Item = PayrollCalculationInput['payItems'][number]
const basic = (amount: string): Item => ({ kind: 'BASIC_SALARY', name: 'Basic salary', amount, isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null })
const input = (kind: EngineInput['kind'], amount: string, isTaxable = true, description: string | null = null): EngineInput => ({ kind, amount, isTaxable, description })
const run = (payItems: Item[], inputs: EngineInput[] = [], period = '2026-10') => calculatePayroll({ period, payItems, inputs })

describe('issues: a code and a severity for everything worth telling the person', () => {
  it('reports a missing basic salary as an ERROR, and still gives the old warning text', () => {
    const r = run([])
    expect(r.issues).toEqual([{ code: 'NO_BASIC_SALARY', severity: 'ERROR', message: 'No basic salary applies in 2026-10.' }])
    expect(r.warnings).toEqual(['No basic salary applies in 2026-10.'])
  })

  it('reports unpaid leave larger than the pay as an ERROR', () => {
    const r = run([basic('30000')], [input('UNPAID_LEAVE', '30000.00', false), input('UNPAID_LEAVE', '1000.00', false)])
    expect(r.issues.map((i) => [i.code, i.severity])).toEqual([['UNPAID_LEAVE_EXCEEDS_PAY', 'ERROR']])
  })

  it('reports deductions larger than the pay as an ERROR, with the shortfall in the message', () => {
    const r = run([basic('30000')], [input('DEDUCTION', '28000.00', false, 'Loan')])
    expect(r.issues).toEqual([{ code: 'DEDUCTIONS_EXCEED_PAY', severity: 'ERROR', message: 'The deductions are 1806.25 more than the pay, so net pay is shown as nil.' }])
    expect(r.shortfall).toBe('1806.25')
  })

  it('reports rates that may be out of date as a WARNING only', () => {
    const r = run([basic('100000')], [], '2027-03')
    expect(r.issues.map((i) => [i.code, i.severity])).toEqual([['RATES_UNVERIFIED', 'WARNING']])
    expect(r.warnings).toHaveLength(1)
  })

  it('keeps `warnings` and `issues` saying the same thing, in the same order', () => {
    const r = run([], [], '2027-03')
    expect(r.warnings).toEqual(r.issues.map((i) => i.message))
    expect(r.issues.map((i) => i.code)).toEqual(['RATES_UNVERIFIED', 'NO_BASIC_SALARY'])
  })
})