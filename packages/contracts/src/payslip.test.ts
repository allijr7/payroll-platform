import { describe, expect, it } from 'vitest'
import { calculatePayroll } from './payroll-engine'
import { buildPayslip, payslipFileName, toPayslipSummary, type PayslipEmployee } from './payslip'

const basic = (amount: string) => ({ kind: 'BASIC_SALARY' as const, name: 'Basic salary', amount, isTaxable: true, effectiveFrom: '2026-01-01', effectiveTo: null })
const calculation = calculatePayroll({
  period: '2026-10',
  payItems: [basic('100000.00'), { kind: 'DEDUCTION', name: 'SACCO', amount: '2000.00', isTaxable: false, effectiveFrom: '2026-01-01', effectiveTo: null }],
  inputs: [],
})
const employee: PayslipEmployee = {
  id: 'e1', number: 'EMP-001', name: 'Wanjiru Kamau', jobTitle: 'Driver', department: 'Operations',
  kraPin: 'A012345678Z', nssfNumber: '1234567', shaNumber: 'SHA-777',
}
const payslip = buildPayslip({
  run: { id: 'run-1', period: '2026-10', finalizedAt: '2026-11-02T07:00:00.000Z' },
  employer: { name: 'UrbanLink Logistics Ltd', kraPin: 'P051234567X' },
  employee,
  calculation,
})

describe('buildPayslip', () => {
  it('carries who it is for, who pays, and which run and month', () => {
    expect(payslip).toMatchObject({
      runId: 'run-1', period: '2026-10', finalizedAt: '2026-11-02T07:00:00.000Z',
      employer: { name: 'UrbanLink Logistics Ltd', kraPin: 'P051234567X' },
      employee: { number: 'EMP-001', name: 'Wanjiru Kamau', kraPin: 'A012345678Z', jobTitle: 'Driver' },
    })
  })

  it('carries the figures exactly as the engine worked them out', () => {
    expect(payslip.grossPay).toBe('100000.00')
    expect(payslip.taxablePay).toBe('89750.00')
    expect(payslip.paye).toBe('19308.35')
    expect(payslip.statutory.map((l) => [l.label, l.amount])).toEqual([['NSSF', '6000.00'], ['SHIF', '2750.00'], ['Affordable Housing Levy', '1500.00']])
    expect(payslip.deductions).toEqual([{ code: 'DEDUCTION', label: 'SACCO', amount: '2000.00' }])
    expect(payslip.totalDeductions).toBe('31558.35')
    expect(payslip.netPay).toBe('68441.65')
    expect(payslip.employerContributions).toEqual({ nssf: '6000.00', housingLevy: '1500.00', total: '7500.00' })
  })

  it('leaves off what the engine says about itself: issues, warnings and the rate check date are not for an employee to take home', () => {
    const keys = Object.keys(payslip)
    for (const internal of ['issues', 'warnings', 'shortfall', 'ratesDate', 'nssf']) expect(keys).not.toContain(internal)
    expect(JSON.stringify(payslip)).not.toContain('statutory rates were last checked')
  })

  it('shows what it must not invent: nothing for a missing KRA PIN', () => {
    const bare = buildPayslip({ run: { id: 'r', period: '2026-10', finalizedAt: 'x' }, employer: { name: 'Acme', kraPin: null }, employee: { ...employee, kraPin: null, nssfNumber: null, shaNumber: null, jobTitle: null, department: null }, calculation })
    expect(bare.employee).toMatchObject({ kraPin: null, nssfNumber: null, shaNumber: null, jobTitle: null, department: null })
    expect(bare.employer.kraPin).toBeNull()
  })
})

describe('toPayslipSummary', () => {
  it('keeps just what a list of payslips needs', () => {
    expect(toPayslipSummary(payslip)).toEqual({ runId: 'run-1', employeeId: 'e1', period: '2026-10', grossPay: '100000.00', netPay: '68441.65', finalizedAt: '2026-11-02T07:00:00.000Z' })
  })
})

describe('payslipFileName', () => {
  it('names the file by employee and month', () => {
    expect(payslipFileName('EMP-001', '2026-10')).toBe('payslip-EMP-001-2026-10.pdf')
  })

  it('can never be tricked into another folder or another kind of file', () => {
    expect(payslipFileName('../../etc/passwd', '2026-10')).toBe('payslip-------etc-passwd-2026-10.pdf')
    expect(payslipFileName('EMP 7"; rm -rf', '2026-10')).toBe('payslip-EMP-7---rm--rf-2026-10.pdf')
    expect(payslipFileName('a\r\nb', '2026-10')).not.toMatch(/[\r\n]/)
  })
})