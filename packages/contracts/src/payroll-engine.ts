import { formatMoney, normalizeMoney, parseMoney, sumMoney } from './money'
import { periodEnd } from './periods'
import { isEarningKind, isGrossReductionKind, type PayrollInputKind } from './payroll-inputs'
import { summarizePay, type PayItemDto } from './pay'
import { calculateHousingLevy, calculateNssf, calculatePaye, calculateShif, type NssfResult, type PayeResult } from './statutory'
import { RATES_CHECKED_ON, RATES_VALID_THROUGH, ratesOn } from './statutory-rates'

// The calculation engine. A PURE function: pay and inputs go in, a complete breakdown comes out. It never
// reads a database, a clock or a setting, so the same answer comes out every time, in the browser, on the
// server, in a payroll run or in a test.

// What the engine needs to know about one payroll input
export interface EngineInput {
  kind: PayrollInputKind
  description: string | null
  amount: string
  isTaxable: boolean
}

export interface PayrollCalculationInput {
  period: string // "2026-10"
  // Every pay item the employee has ever had. The engine picks the ones that apply in the month.
  payItems: Pick<PayItemDto, 'kind' | 'name' | 'amount' | 'isTaxable' | 'effectiveFrom' | 'effectiveTo'>[]
  // That month's payroll inputs for the employee
  inputs: EngineInput[]
}

export interface PayrollLine {
  code: string // a steady name for the line, such as "NSSF" or "INPUT_BONUS"
  label: string // what a payslip would print
  amount: string
  isTaxable?: boolean
}

// Something worth telling the person about. An ERROR means the figures cannot be trusted or paid as they are:
// a payroll run will not go forward with one. A WARNING is information only.
export type IssueSeverity = 'ERROR' | 'WARNING'
export type IssueCode = 'NO_BASIC_SALARY' | 'UNPAID_LEAVE_EXCEEDS_PAY' | 'DEDUCTIONS_EXCEED_PAY' | 'RATES_UNVERIFIED'
export interface PayrollIssue {
  code: IssueCode
  severity: IssueSeverity
  message: string
}

export interface PayrollResult {
  period: string
  ratesDate: string // the day whose statutory rates were used (the last day of the month)
  earnings: PayrollLine[] // basic salary, allowances and earning inputs
  reductions: PayrollLine[] // unpaid leave
  grossPay: string // all earnings, minus unpaid leave
  taxableGross: string // the part of it that tax and the statutory contributions are based on
  statutory: PayrollLine[] // NSSF, SHIF and the housing levy, paid by the employee
  taxablePay: string // taxable gross, minus the statutory deductions that are allowed before tax
  taxBeforeRelief: string
  personalRelief: string
  paye: string
  deductions: PayrollLine[] // the employee's own deductions, taken after tax
  totalDeductions: string // statutory + PAYE + the employee's own deductions: everything taken from gross
  netPay: string
  shortfall: string // how much the deductions exceed the pay, when they do (net pay is then shown as 0)
  nssf: NssfResult // the tiers, for reports
  employer: { nssf: string; housingLevy: string; total: string } // what the employer pays on top
  issues: PayrollIssue[] // the same findings as `warnings`, with a code and a severity
  warnings: string[]
}

const INPUT_LABELS: Record<PayrollInputKind, string> = {
  OVERTIME: 'Overtime',
  BONUS: 'Bonus',
  COMMISSION: 'Commission',
  EXTRA_EARNING: 'Extra earning',
  UNPAID_LEAVE: 'Unpaid leave',
  DEDUCTION: 'Deduction',
}
const inputLabel = (input: EngineInput) => (input.description ? `${INPUT_LABELS[input.kind]}: ${input.description}` : INPUT_LABELS[input.kind])
const inputLine = (input: EngineInput): PayrollLine => ({ code: `INPUT_${input.kind}`, label: inputLabel(input), amount: normalizeMoney(input.amount), isTaxable: input.isTaxable })

// Whole cents as plain numbers: exact for any sum of salaries, and easy to subtract.
const cents = (amount: string) => parseMoney(amount)

export function calculatePayroll({ period, payItems, inputs }: PayrollCalculationInput): PayrollResult {
  const lastDay = periodEnd(period)
  const rates = ratesOn(lastDay) // refuses a month the engine does not cover
  const issues: PayrollIssue[] = []
  if (period > RATES_VALID_THROUGH) {
    issues.push({
      code: 'RATES_UNVERIFIED',
      severity: 'WARNING',
      message: `The statutory rates were last checked on ${RATES_CHECKED_ON} and may have changed since (NSSF raises its limits every February). Check them before relying on ${period}.`,
    })
  }

  // 1. What the employee is paid: the pay items in force on the month's last day, then the month's inputs
  const pay = summarizePay(payItems, lastDay)
  const earnings: PayrollLine[] = []
  // Every amount is tidied to two decimals here, so a payslip line always reads "90000.00", whoever called the engine
  if (pay.basicSalary) earnings.push({ code: 'BASIC_SALARY', label: 'Basic salary', amount: normalizeMoney(pay.basicSalary), isTaxable: true })
  else issues.push({ code: 'NO_BASIC_SALARY', severity: 'ERROR', message: `No basic salary applies in ${period}.` })
  for (const allowance of pay.allowances) earnings.push({ code: 'ALLOWANCE', label: allowance.name, amount: normalizeMoney(allowance.amount), isTaxable: allowance.isTaxable })
  for (const input of inputs.filter((i) => isEarningKind(i.kind))) earnings.push(inputLine(input))
  const reductions = inputs.filter((i) => isGrossReductionKind(i.kind)).map(inputLine)

  // 2. Gross pay, and the taxable part of it. Unpaid leave takes off both: the pay was never earned.
  const earned = cents(sumMoney(earnings.map((l) => l.amount)))
  const earnedTaxable = cents(sumMoney(earnings.filter((l) => l.isTaxable).map((l) => l.amount)))
  const reduction = cents(sumMoney(reductions.map((l) => l.amount)))
  let gross = earned - reduction
  let taxableGross = earnedTaxable - reduction
  if (gross < 0 || taxableGross < 0) {
    issues.push({ code: 'UNPAID_LEAVE_EXCEEDS_PAY', severity: 'ERROR', message: 'Unpaid leave is more than the pay it comes off, so pay is shown as nil.' })
    gross = Math.max(gross, 0)
    taxableGross = Math.max(taxableGross, 0)
  }
  const grossText = formatMoney(gross)
  const taxableGrossText = formatMoney(taxableGross)

  // 3. The statutory contributions, all worked out on taxable gross pay
  const nssf = calculateNssf(taxableGrossText, rates.nssf)
  const shif = calculateShif(taxableGrossText, rates.shif)
  const housing = calculateHousingLevy(taxableGrossText, rates.housingLevy)
  const statutory: PayrollLine[] = [
    { code: 'NSSF', label: 'NSSF', amount: nssf.employee },
    { code: 'SHIF', label: 'SHIF', amount: shif },
    { code: 'AHL', label: 'Affordable Housing Levy', amount: housing.employee },
  ]

  // 4. PAYE: all three are allowed as deductions from pay before tax is worked out
  const taxablePay = formatMoney(Math.max(taxableGross - cents(nssf.employee) - cents(shif) - cents(housing.employee), 0))
  const tax: PayeResult = calculatePaye(taxablePay, rates.paye)

  // 5. The employee's own deductions come off after tax: pay-item deductions and deduction inputs
  const deductions: PayrollLine[] = [
    ...pay.deductions.map((d): PayrollLine => ({ code: 'DEDUCTION', label: d.name, amount: normalizeMoney(d.amount) })),
    ...inputs.filter((i) => i.kind === 'DEDUCTION').map(inputLine),
  ]

  // 6. Net pay
  const taken = cents(sumMoney([nssf.employee, shif, housing.employee, tax.paye, ...deductions.map((d) => d.amount)]))
  const net = gross - taken
  if (net < 0) {
    issues.push({ code: 'DEDUCTIONS_EXCEED_PAY', severity: 'ERROR', message: `The deductions are ${formatMoney(-net)} more than the pay, so net pay is shown as nil.` })
  }

  return {
    period,
    ratesDate: lastDay,
    earnings,
    reductions,
    grossPay: grossText,
    taxableGross: taxableGrossText,
    statutory,
    taxablePay,
    taxBeforeRelief: tax.taxBeforeRelief,
    personalRelief: tax.personalRelief,
    paye: tax.paye,
    deductions,
    totalDeductions: formatMoney(taken),
    netPay: formatMoney(Math.max(net, 0)),
    shortfall: formatMoney(Math.max(-net, 0)),
    nssf,
    employer: { nssf: nssf.employer, housingLevy: housing.employer, total: sumMoney([nssf.employer, housing.employer]) },
    issues,
    warnings: issues.map((i) => i.message),
  }
}