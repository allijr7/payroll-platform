import { describe, expect, it } from 'vitest'
import { summarizePay } from './pay'

type Item = Parameters<typeof summarizePay>[0][number]
const item = (kind: Item['kind'], name: string, amount: string, effectiveFrom: string, effectiveTo: string | null = null, isTaxable = true): Item => ({
  kind, name, amount, isTaxable, effectiveFrom, effectiveTo,
})

const BASIC_OLD = item('BASIC_SALARY', 'Basic salary', '85000.00', '2026-01-01', '2026-06-30')
const BASIC_NEW = item('BASIC_SALARY', 'Basic salary', '95000.00', '2026-07-01')
const HOUSE = item('ALLOWANCE', 'House allowance', '15000.00', '2026-01-01')
const TRANSPORT = item('ALLOWANCE', 'Transport', '5000.50', '2026-01-01', null, false)
const SACCO = item('DEDUCTION', 'SACCO', '2000.00', '2026-01-01', '2026-12-31')
const ALL = [BASIC_OLD, BASIC_NEW, HOUSE, TRANSPORT, SACCO]

describe('summarizePay', () => {
  it('adds up what applies on a day: gross, taxable gross and deductions', () => {
    const pay = summarizePay(ALL, '2026-03-15')
    expect(pay.basicSalary).toBe('85000.00')
    expect(pay.grossPay).toBe('105000.50') // 85000 + 15000 + 5000.50
    expect(pay.taxableGross).toBe('100000.00') // transport is not taxable
    expect(pay.totalDeductions).toBe('2000.00')
    expect(pay.allowances.map((a) => a.name)).toEqual(['House allowance', 'Transport'])
  })

  it('switches to the new salary on the day a raise starts, and not a day before', () => {
    expect(summarizePay(ALL, '2026-06-30').basicSalary).toBe('85000.00')
    expect(summarizePay(ALL, '2026-07-01').basicSalary).toBe('95000.00')
    expect(summarizePay(ALL, '2026-07-01').grossPay).toBe('115000.50')
  })

  it('includes an item on its last day and drops it the day after', () => {
    expect(summarizePay(ALL, '2026-12-31').totalDeductions).toBe('2000.00')
    expect(summarizePay(ALL, '2027-01-01').totalDeductions).toBe('0.00')
  })

  it('knows nothing applies before the first item starts', () => {
    const pay = summarizePay(ALL, '2025-12-31')
    expect(pay.basicSalary).toBeNull()
    expect(pay.grossPay).toBe('0.00')
    expect(pay.taxableGross).toBe('0.00')
    expect(pay.allowances).toEqual([])
  })

  it('copes with allowances but no basic salary yet', () => {
    expect(summarizePay([HOUSE], '2026-03-15')).toMatchObject({ basicSalary: null, grossPay: '15000.00', taxableGross: '15000.00' })
  })

  it('does not drift on awkward cents', () => {
    const items = [item('BASIC_SALARY', 'Basic salary', '0.10', '2026-01-01'), item('ALLOWANCE', 'Bonus', '0.20', '2026-01-01')]
    expect(summarizePay(items, '2026-02-01').grossPay).toBe('0.30')
  })

  it('lists lines in a stable order, ignoring letter case', () => {
    const items = [item('ALLOWANCE', 'transport', '1.00', '2026-01-01'), item('ALLOWANCE', 'Airtime', '2.00', '2026-01-01'), item('ALLOWANCE', 'House', '3.00', '2026-01-01')]
    expect(summarizePay(items, '2026-02-01').allowances.map((a) => a.name)).toEqual(['Airtime', 'House', 'transport'])
  })

  it('reports the date it was worked out for', () => {
    expect(summarizePay(ALL, '2026-03-15').date).toBe('2026-03-15')
  })
})