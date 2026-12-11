import { describe, expect, it } from 'vitest'
import { calculatePayroll, type EngineInput, type PayrollCalculationInput } from './payroll-engine'

type Item = PayrollCalculationInput['payItems'][number]
const item = (kind: Item['kind'], name: string, amount: string, effectiveFrom = '2026-01-01', effectiveTo: string | null = null, isTaxable = true): Item => ({
  kind, name, amount, isTaxable, effectiveFrom, effectiveTo,
})
const basic = (amount: string, from = '2026-01-01', to: string | null = null) => item('BASIC_SALARY', 'Basic salary', amount, from, to)
const input = (kind: EngineInput['kind'], amount: string, isTaxable = true, description: string | null = null): EngineInput => ({ kind, amount, isTaxable, description })
const run = (payItems: Item[], inputs: EngineInput[] = [], period = '2026-10') => calculatePayroll({ period, payItems, inputs })

describe('the headline example: 100,000 gross, basic salary only', () => {
  const result = run([basic('100000')])

  it('works out every figure, by hand as well as by machine', () => {
    expect(result.grossPay).toBe('100000.00')
    expect(result.taxableGross).toBe('100000.00')
    expect(result.statutory).toEqual([
      { code: 'NSSF', label: 'NSSF', amount: '6000.00' },
      { code: 'SHIF', label: 'SHIF', amount: '2750.00' },
      { code: 'AHL', label: 'Affordable Housing Levy', amount: '1500.00' },
    ])
    expect(result.taxablePay).toBe('89750.00')
    expect(result.taxBeforeRelief).toBe('21708.35')
    expect(result.personalRelief).toBe('2400.00')
    expect(result.paye).toBe('19308.35')
    expect(result.totalDeductions).toBe('29558.35')
    expect(result.netPay).toBe('70441.65')
    expect(result.shortfall).toBe('0.00')
  })

  it('also works out what the employer pays on top, and warns of nothing', () => {
    expect(result.employer).toEqual({ nssf: '6000.00', housingLevy: '1500.00', total: '7500.00' })
    expect(result.warnings).toEqual([])
    expect(result.ratesDate).toBe('2026-10-31')
  })

  it('splits the NSSF into its two tiers for reports', () => {
    expect(result.nssf).toMatchObject({ tierI: '540.00', tierII: '5460.00' })
  })
})

describe('allowances and deductions from the pay items', () => {
  const items = [
    basic('90000'),
    item('ALLOWANCE', 'House allowance', '15000'),
    item('ALLOWANCE', 'Transport', '5000.50', '2026-01-01', null, false), // pays out, but is not taxed
    item('DEDUCTION', 'SACCO', '2000', '2026-01-01', null, false),
  ]
  const result = run(items)

  it('counts a non-taxable allowance in gross pay but not in the taxable base', () => {
    expect(result.grossPay).toBe('110000.50')
    expect(result.taxableGross).toBe('105000.00')
  })

  it('works out the contributions and PAYE on the taxable base only', () => {
    expect(result.statutory.map((l) => l.amount)).toEqual(['6300.00', '2887.50', '1575.00'])
    expect(result.taxablePay).toBe('94237.50')
    expect(result.paye).toBe('20654.60')
  })

  it('takes the employee\'s own deduction off after tax', () => {
    expect(result.deductions).toEqual([{ code: 'DEDUCTION', label: 'SACCO', amount: '2000.00' }])
    expect(result.netPay).toBe('76583.40') // 110,000.50 - 6,300 - 2,887.50 - 1,575 - 20,654.60 - 2,000
  })

  it('lists every earning as its own line, for a payslip', () => {
    expect(result.earnings.map((l) => [l.code, l.label, l.amount, l.isTaxable])).toEqual([
      ['BASIC_SALARY', 'Basic salary', '90000.00', true],
      ['ALLOWANCE', 'House allowance', '15000.00', true],
      ['ALLOWANCE', 'Transport', '5000.50', false],
    ])
  })
})

describe('the month\'s payroll inputs', () => {
  const items = [basic('99000')]
  const inputs = [
    input('OVERTIME', '6600.00'),
    input('BONUS', '5000.50', true, 'Q3 target'),
    input('EXTRA_EARNING', '1200.00', false, 'Mileage'),
    input('UNPAID_LEAVE', '8250.00', false),
    input('DEDUCTION', '2000.00', false, 'Advance'),
  ]
  const result = run(items, inputs)

  it('adds earnings, takes off unpaid leave before tax, and recovers a deduction after it', () => {
    expect(result.grossPay).toBe('103550.50') // 99,000 + 6,600 + 5,000.50 + 1,200 - 8,250
    expect(result.taxableGross).toBe('102350.50') // the mileage refund is not taxable
    expect(result.reductions).toEqual([{ code: 'INPUT_UNPAID_LEAVE', label: 'Unpaid leave', amount: '8250.00', isTaxable: false }])
  })

  it('bases the statutory deductions and PAYE on the reduced taxable gross', () => {
    expect(result.statutory.map((l) => l.amount)).toEqual(['6141.03', '2814.64', '1535.26'])
    expect(result.taxablePay).toBe('91859.57')
    expect(result.paye).toBe('19941.22') // 2,400 + 2,083.25 + 59,526.57 at 30% = 22,341.22, less the 2,400 relief
  })

  it('labels each input line, with its description', () => {
    expect(result.earnings.map((l) => l.label)).toEqual(['Basic salary', 'Overtime', 'Bonus: Q3 target', 'Extra earning: Mileage'])
    expect(result.deductions).toEqual([{ code: 'INPUT_DEDUCTION', label: 'Deduction: Advance', amount: '2000.00', isTaxable: false }])
  })

  it('arrives at a net pay that adds up', () => {
    expect(result.totalDeductions).toBe('32432.15') // 6,141.03 + 2,814.64 + 1,535.26 + 19,941.22 + 2,000
    expect(result.netPay).toBe('71118.35')
  })
})

describe('edge cases', () => {
  it('pays no PAYE to a low earner (the relief cancels the tax), and charges the minimum SHIF', () => {
    const result = run([basic('8000')])
    expect(result.statutory.map((l) => l.amount)).toEqual(['480.00', '300.00', '120.00']) // SHIF minimum
    expect(result.taxablePay).toBe('7100.00')
    expect(result.paye).toBe('0.00')
    expect(result.netPay).toBe('7100.00')
  })

  it('caps NSSF at the upper limit and uses the 35% band for a very high earner', () => {
    const result = run([basic('1000000')])
    expect(result.statutory.map((l) => l.amount)).toEqual(['6480.00', '27500.00', '15000.00'])
    expect(result.taxablePay).toBe('951020.00')
    expect(result.paye).toBe('292740.35')
    expect(result.netPay).toBe('658279.65')
  })

  it('uses the basic salary in force on the LAST day of the month', () => {
    const raise = [basic('90000', '2026-01-01', '2026-10-14'), basic('99000', '2026-10-15')]
    expect(run(raise).grossPay).toBe('99000.00')
    expect(run(raise, [], '2026-09').grossPay).toBe('90000.00')
  })

  it('uses the NSSF limits of the month: February 2026 is when they went up', () => {
    expect(run([basic('100000')], [], '2026-01').statutory[0]!.amount).toBe('4320.00') // limit 72,000
    expect(run([basic('100000')], [], '2026-02').statutory[0]!.amount).toBe('6000.00') // limit 108,000
  })

  it('works out a month with nothing in it, and says why', () => {
    const result = run([])
    expect(result.grossPay).toBe('0.00')
    expect(result.netPay).toBe('0.00')
    expect(result.statutory.map((l) => l.amount)).toEqual(['0.00', '0.00', '0.00'])
    expect(result.warnings).toEqual(['No basic salary applies in 2026-10.'])
  })

  it('warns when unpaid leave is more than the pay, and still gives sensible figures', () => {
    const result = run([basic('30000')], [input('UNPAID_LEAVE', '30000.00', false), input('UNPAID_LEAVE', '1000.00', false)])
    expect(result.grossPay).toBe('0.00')
    expect(result.netPay).toBe('0.00')
    expect(result.warnings).toContain('Unpaid leave is more than the pay it comes off, so pay is shown as nil.')
  })

  it('shows the shortfall when the deductions are more than the pay, instead of a negative net', () => {
    const result = run([basic('30000')], [input('DEDUCTION', '25000.00', false, 'Loan')])
    // 30,000 - 1,800 - 825 - 450 - PAYE 731.25 = 26,193.75, less the 25,000 loan = 1,193.75: still positive
    expect(result.netPay).toBe('1193.75')
    const worse = run([basic('30000')], [input('DEDUCTION', '28000.00', false, 'Loan')])
    expect(worse.netPay).toBe('0.00')
    expect(worse.shortfall).toBe('1806.25') // taken: 1,800 + 825 + 450 + 731.25 + 28,000 = 31,806.25, against pay of 30,000
    expect(worse.warnings).toEqual(['The deductions are 1806.25 more than the pay, so net pay is shown as nil.'])
  })

  it('refuses a month before the first it supports', () => {
    expect(() => run([basic('100000')], [], '2024-12')).toThrow('from 2025-01 onwards')
  })

  it('warns that the rates may be out of date for a month after the last one checked', () => {
    expect(run([basic('100000')], [], '2027-03').warnings[0]).toContain('may have changed since')
    expect(run([basic('100000')], [], '2027-01').warnings).toEqual([])
  })

  it('gives the same answer every time', () => {
    const args = [[basic('90000'), item('ALLOWANCE', 'House', '15000')], [input('BONUS', '1000.00')]] as const
    expect(run([...args[0]], [...args[1]])).toEqual(run([...args[0]], [...args[1]]))
  })
})