import { sumMoney } from './money'
import { can } from './permissions'
import type { PayrollResult } from './payroll-engine'
import type { UserRole } from './roles'
import type { CsvColumn, CsvTable } from './csv'

// Reports are built from FINALIZED payroll only: from the calculations stored when each run was calculated, so
// they read the same whenever they are produced.

export const REPORT_KINDS = ['register', 'paye', 'nssf', 'shif', 'housing-levy', 'p9'] as const
export type ReportKind = (typeof REPORT_KINDS)[number]

export const REPORTS: Record<ReportKind, { label: string; description: string; needsIdentifiers: boolean }> = {
  register: { label: 'Payroll register', description: 'Every employee: gross pay, each deduction and net pay', needsIdentifiers: false },
  paye: { label: 'PAYE schedule', description: 'Tax for each employee, for the return to KRA', needsIdentifiers: true },
  nssf: { label: 'NSSF schedule', description: 'Employee and employer contributions, by tier', needsIdentifiers: true },
  shif: { label: 'SHIF schedule', description: 'Each employee\'s SHIF contribution', needsIdentifiers: true },
  'housing-levy': { label: 'Housing levy schedule', description: 'Employee and employer shares of the levy', needsIdentifiers: true },
  p9: { label: 'P9 tax deduction card', description: 'One employee\'s year of pay and tax, month by month', needsIdentifiers: true },
}

// Anyone who may read reports may open the register. The schedules and the P9 carry KRA PINs and NSSF and SHA
// numbers, so they also need the permission to see those. (Approvers can read reports, but not those numbers.)
export function canViewReport(role: UserRole, kind: ReportKind): boolean {
  return can(role, 'report:read') && (!REPORTS[kind].needsIdentifiers || can(role, 'employee:read-sensitive'))
}

// What a report needs to know about one employee in the run
export interface ReportLine {
  employeeNumber: string
  employeeName: string
  kraPin: string | null
  nssfNumber: string | null
  shaNumber: string | null
  calculation: PayrollResult
}

// A table of text cells: shown on screen as it is, and written to CSV by tableToCsv
export interface ReportTable extends CsvTable {
  title: string
  period: string // "2026-10", or "2026" for a P9
}

const text = (header: string): CsvColumn => ({ header, kind: 'text' })
const money = (header: string): CsvColumn => ({ header, kind: 'money' })

// Adds up every money column for a TOTAL row, adding amounts exactly (never as floating-point numbers)
function build(title: string, period: string, columns: CsvColumn[], rows: string[][]): ReportTable {
  const totals = columns.map((column, index) => {
    if (column.kind === 'text') return index === 0 ? 'TOTAL' : ''
    return sumMoney(rows.map((row) => row[index]!).filter((cell) => cell !== ''))
  })
  return { title, period, columns, rows, totals }
}

const otherDeductions = (c: PayrollResult) => sumMoney(c.deductions.map((d) => d.amount))
const statutoryAmount = (c: PayrollResult, code: string) => c.statutory.find((line) => line.code === code)?.amount ?? '0.00'

export function buildRegister(period: string, lines: ReportLine[]): ReportTable {
  return build(
    `Payroll register: ${period}`,
    period,
    [
      text('Employee no'), text('Name'), money('Gross pay'), money('Taxable gross pay'),
      money('NSSF'), money('SHIF'), money('Housing levy'), money('PAYE'), money('Other deductions'),
      money('Total deductions'), money('Net pay'), money('Employer NSSF'), money('Employer housing levy'),
    ],
    lines.map(({ employeeNumber, employeeName, calculation: c }) => [
      employeeNumber, employeeName, c.grossPay, c.taxableGross,
      statutoryAmount(c, 'NSSF'), statutoryAmount(c, 'SHIF'), statutoryAmount(c, 'AHL'), c.paye, otherDeductions(c),
      c.totalDeductions, c.netPay, c.employer.nssf, c.employer.housingLevy,
    ]),
  )
}

export function buildPayeSchedule(period: string, lines: ReportLine[]): ReportTable {
  return build(
    `PAYE schedule: ${period}`,
    period,
    [
      text('KRA PIN'), text('Employee no'), text('Name'), money('Gross pay'),
      money('NSSF'), money('SHIF'), money('Housing levy'), money('Taxable pay'),
      money('Tax before relief'), money('Personal relief'), money('PAYE'),
    ],
    lines.map(({ kraPin, employeeNumber, employeeName, calculation: c }) => [
      kraPin ?? '', employeeNumber, employeeName, c.grossPay,
      statutoryAmount(c, 'NSSF'), statutoryAmount(c, 'SHIF'), statutoryAmount(c, 'AHL'), c.taxablePay,
      c.taxBeforeRelief, c.personalRelief, c.paye,
    ]),
  )
}

export function buildNssfSchedule(period: string, lines: ReportLine[]): ReportTable {
  return build(
    `NSSF schedule: ${period}`,
    period,
    [
      text('NSSF number'), text('Employee no'), text('Name'), money('Pensionable pay'),
      money('Tier I'), money('Tier II'), money('Employee contribution'), money('Employer contribution'), money('Total'),
    ],
    lines.map(({ nssfNumber, employeeNumber, employeeName, calculation: c }) => [
      nssfNumber ?? '', employeeNumber, employeeName, c.taxableGross,
      c.nssf.tierI, c.nssf.tierII, c.nssf.employee, c.nssf.employer, sumMoney([c.nssf.employee, c.nssf.employer]),
    ]),
  )
}

export function buildShifSchedule(period: string, lines: ReportLine[]): ReportTable {
  return build(
    `SHIF schedule: ${period}`,
    period,
    [text('SHA number'), text('Employee no'), text('Name'), money('Contribution base'), money('SHIF')],
    lines.map(({ shaNumber, employeeNumber, employeeName, calculation: c }) => [
      shaNumber ?? '', employeeNumber, employeeName, c.taxableGross, statutoryAmount(c, 'SHIF'),
    ]),
  )
}

export function buildHousingLevySchedule(period: string, lines: ReportLine[]): ReportTable {
  return build(
    `Housing levy schedule: ${period}`,
    period,
    [text('KRA PIN'), text('Employee no'), text('Name'), money('Levy base'), money('Employee share'), money('Employer share'), money('Total')],
    lines.map(({ kraPin, employeeNumber, employeeName, calculation: c }) => [
      kraPin ?? '', employeeNumber, employeeName, c.taxableGross,
      statutoryAmount(c, 'AHL'), c.employer.housingLevy, sumMoney([statutoryAmount(c, 'AHL'), c.employer.housingLevy]),
    ]),
  )
}

// ---- the month's totals, and what has to be paid over --------------------------------------------------

export interface Remittance {
  code: 'PAYE' | 'NSSF' | 'SHIF' | 'AHL'
  label: string
  payableTo: 'KRA' | 'NSSF' | 'SHA'
  employeeShare: string // taken from the employees' pay
  employerShare: string // paid by the employer on top
  total: string // what is paid over
}

export interface StatutorySummary {
  period: string
  employeeCount: number
  grossPay: string
  otherDeductions: string
  netPay: string
  employerCost: string // the employer's NSSF and housing levy
  remittances: Remittance[]
}

export function buildStatutorySummary(period: string, lines: ReportLine[]): StatutorySummary {
  const sum = (pick: (c: PayrollResult) => string) => sumMoney(lines.map((line) => pick(line.calculation)))
  const remittance = (code: Remittance['code'], label: string, payableTo: Remittance['payableTo'], employeeShare: string, employerShare: string): Remittance => ({
    code, label, payableTo, employeeShare, employerShare, total: sumMoney([employeeShare, employerShare]),
  })
  return {
    period,
    employeeCount: lines.length,
    grossPay: sum((c) => c.grossPay),
    otherDeductions: sumMoney(lines.map((line) => otherDeductions(line.calculation))),
    netPay: sum((c) => c.netPay),
    employerCost: sum((c) => c.employer.total),
    remittances: [
      remittance('PAYE', 'PAYE (income tax)', 'KRA', sum((c) => c.paye), '0.00'),
      remittance('NSSF', 'NSSF contributions', 'NSSF', sum((c) => c.nssf.employee), sum((c) => c.nssf.employer)),
      remittance('SHIF', 'SHIF contributions', 'SHA', sum((c) => statutoryAmount(c, 'SHIF')), '0.00'),
      remittance('AHL', 'Affordable Housing Levy', 'KRA', sum((c) => statutoryAmount(c, 'AHL')), sum((c) => c.employer.housingLevy)),
    ],
  }
}

// ---- P9: one employee's tax year -------------------------------------------------------------------------

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const

// Twelve rows, one for each month of the year, filled in from the finalized runs there are. A month with no
// finalized run is left blank rather than shown as zero, because blank is the truth: nothing was paid or filed.
export function buildP9(year: string, months: { period: string; calculation: PayrollResult }[]): ReportTable {
  const byPeriod = new Map(months.map((m) => [m.period, m.calculation]))
  const columns = [
    text('Month'), money('Basic salary'), money('Gross pay'), money('NSSF'), money('SHIF'), money('Housing levy'),
    money('Taxable pay'), money('Tax charged'), money('Personal relief'), money('PAYE'),
  ]
  const rows = MONTH_NAMES.map((name, index) => {
    const c = byPeriod.get(`${year}-${String(index + 1).padStart(2, '0')}`)
    if (!c) return [name, '', '', '', '', '', '', '', '', '']
    return [
      name,
      c.earnings.find((line) => line.code === 'BASIC_SALARY')?.amount ?? '0.00',
      c.grossPay, statutoryAmount(c, 'NSSF'), statutoryAmount(c, 'SHIF'), statutoryAmount(c, 'AHL'),
      c.taxablePay, c.taxBeforeRelief, c.personalRelief, c.paye,
    ]
  })
  // The totals row starts with the word TOTAL in place of a month, like the others
  return { ...build(`P9 tax deduction card: ${year}`, year, columns, rows) }
}

// ---- file names -------------------------------------------------------------------------------------------

const FILE_LABELS: Record<Exclude<ReportKind, 'p9'>, string> = {
  register: 'payroll-register',
  paye: 'paye-schedule',
  nssf: 'nssf-schedule',
  shif: 'shif-schedule',
  'housing-levy': 'housing-levy-schedule',
}
const safePart = (value: string) => value.replace(/[^A-Za-z0-9-]/g, '-')

export const reportFileName = (kind: Exclude<ReportKind, 'p9'>, period: string): string => `${FILE_LABELS[kind]}-${safePart(period)}.csv`
export const p9FileName = (employeeNumber: string, year: string): string => `p9-${safePart(employeeNumber)}-${safePart(year)}.csv`