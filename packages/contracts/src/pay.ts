import { isActiveOn, type RangeStatus } from './date-ranges'
import { sumMoney } from './money'

export const PAY_ITEM_KINDS = ['BASIC_SALARY', 'ALLOWANCE', 'DEDUCTION'] as const
export type PayItemKind = (typeof PAY_ITEM_KINDS)[number]

// The one reserved name. Every employee's basic salary is called this, which is also what the
// database insists on, and what stops an allowance borrowing the name.
export const BASIC_SALARY_NAME = 'Basic salary'

export interface PayItemDto {
  id: string
  employeeId: string
  kind: PayItemKind
  name: string
  amount: string // "85000.50": exact text, never a JS number
  isTaxable: boolean
  effectiveFrom: string // YYYY-MM-DD
  effectiveTo: string | null
  status: RangeStatus
}

export interface PayLine {
  name: string
  amount: string
  isTaxable: boolean
}

// What an employee is paid on one particular day: the answer payroll will ask for each period.
export interface PaySummary {
  date: string
  basicSalary: string | null // null when no basic salary applies on that day
  allowances: PayLine[]
  deductions: PayLine[]
  grossPay: string // basic salary plus every allowance
  taxableGross: string // basic salary plus the taxable allowances (what tax will be worked out on)
  totalDeductions: string // the employee's own deductions (statutory ones are worked out later)
}

type PayItemLike = Pick<PayItemDto, 'kind' | 'name' | 'amount' | 'isTaxable' | 'effectiveFrom' | 'effectiveTo'>

const byName = (a: PayLine, b: PayLine) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0)

// Picks the items that apply on `date` (first and last day included) and adds them up.
export function summarizePay(items: PayItemLike[], date: string): PaySummary {
  const active = items.filter((item) => isActiveOn({ start: item.effectiveFrom, end: item.effectiveTo }, date))
  const line = ({ name, amount, isTaxable }: PayItemLike): PayLine => ({ name, amount, isTaxable })

  const basicSalary = active.find((item) => item.kind === 'BASIC_SALARY')?.amount ?? null
  const allowances = active.filter((item) => item.kind === 'ALLOWANCE').map(line).sort(byName)
  const deductions = active.filter((item) => item.kind === 'DEDUCTION').map(line).sort(byName)

  const basic = basicSalary ? [basicSalary] : []
  return {
    date,
    basicSalary,
    allowances,
    deductions,
    grossPay: sumMoney([...basic, ...allowances.map((a) => a.amount)]),
    taxableGross: sumMoney([...basic, ...allowances.filter((a) => a.isTaxable).map((a) => a.amount)]),
    totalDeductions: sumMoney(deductions.map((d) => d.amount)),
  }
}