import type { PayrollLine, PayrollResult } from './payroll-engine'

// A payslip is one employee's finalized month, laid out for the person it belongs to. It is built from the
// calculation stored when the run was calculated (so it never changes after finalization), plus who the employee
// and the employer are.

export interface PayslipEmployee {
  id: string
  number: string
  name: string
  jobTitle: string | null
  department: string | null
  kraPin: string | null
  nssfNumber: string | null
  shaNumber: string | null
}

export interface PayslipEmployer {
  name: string
  kraPin: string | null
}

// One row of "my payslips"
export interface PayslipSummaryDto {
  runId: string
  employeeId: string
  period: string
  grossPay: string
  netPay: string
  finalizedAt: string
}

export interface PayslipDto {
  runId: string
  period: string
  finalizedAt: string
  employer: PayslipEmployer
  employee: PayslipEmployee
  earnings: PayrollLine[]
  reductions: PayrollLine[] // unpaid leave
  grossPay: string
  taxableGross: string
  statutory: PayrollLine[] // NSSF, SHIF, housing levy
  taxablePay: string
  taxBeforeRelief: string
  personalRelief: string
  paye: string
  deductions: PayrollLine[] // the employee's own deductions, after tax
  totalDeductions: string
  netPay: string
  employerContributions: { nssf: string; housingLevy: string; total: string }
}

// Picks what belongs on a payslip out of the engine's result. What the engine says about itself (its issues,
// warnings, rate check dates) is for payroll staff and stays off a document an employee takes home.
export function buildPayslip(input: {
  run: { id: string; period: string; finalizedAt: string }
  employer: PayslipEmployer
  employee: PayslipEmployee
  calculation: PayrollResult
}): PayslipDto {
  const { run, employer, employee, calculation: c } = input
  return {
    runId: run.id,
    period: run.period,
    finalizedAt: run.finalizedAt,
    employer,
    employee,
    earnings: c.earnings,
    reductions: c.reductions,
    grossPay: c.grossPay,
    taxableGross: c.taxableGross,
    statutory: c.statutory,
    taxablePay: c.taxablePay,
    taxBeforeRelief: c.taxBeforeRelief,
    personalRelief: c.personalRelief,
    paye: c.paye,
    deductions: c.deductions,
    totalDeductions: c.totalDeductions,
    netPay: c.netPay,
    employerContributions: c.employer,
  }
}

export function toPayslipSummary(payslip: Pick<PayslipDto, 'runId' | 'period' | 'grossPay' | 'netPay' | 'finalizedAt'> & { employee: Pick<PayslipEmployee, 'id'> }): PayslipSummaryDto {
  return { runId: payslip.runId, employeeId: payslip.employee.id, period: payslip.period, grossPay: payslip.grossPay, netPay: payslip.netPay, finalizedAt: payslip.finalizedAt }
}

// Anything that is not a letter, digit or hyphen becomes a hyphen, so a name can never break out of a file name
const safePart = (text: string) => text.replace(/[^A-Za-z0-9-]/g, '-')

export const payslipFileName = (employeeNumber: string, period: string): string => `payslip-${safePart(employeeNumber)}-${safePart(period)}.pdf`