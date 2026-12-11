import { sumMoney } from './money'
import type { OvertimeRate } from './payroll-calculations'

export const PAYROLL_INPUT_KINDS = ['OVERTIME', 'BONUS', 'COMMISSION', 'EXTRA_EARNING', 'UNPAID_LEAVE', 'DEDUCTION'] as const
export type PayrollInputKind = (typeof PAYROLL_INPUT_KINDS)[number]

// Three different things happen to pay, and tax treats them differently:
//   an earning ADDS to gross pay (overtime, bonus, commission, extra earning)
//   unpaid leave REDUCES gross pay: the pay was never earned, so tax is worked out on less
//   a deduction comes off AFTER tax (an advance being recovered, say): it does not change taxable pay
export const isEarningKind = (kind: PayrollInputKind): boolean => kind !== 'DEDUCTION' && kind !== 'UNPAID_LEAVE'
export const isGrossReductionKind = (kind: PayrollInputKind): boolean => kind === 'UNPAID_LEAVE'

// These two have no obvious name of their own, so the person entering them must say what they are
export const KINDS_NEEDING_A_DESCRIPTION: readonly PayrollInputKind[] = ['EXTRA_EARNING', 'DEDUCTION']

export interface PayrollInputDto {
  id: string
  employeeId: string
  employeeNumber: string
  employeeName: string
  period: string // "2026-10"
  kind: PayrollInputKind
  description: string | null
  amount: string // exact text with two decimals
  isTaxable: boolean
  quantity: string | null // overtime: hours. unpaid leave: days. Otherwise null.
  overtimeRate: OvertimeRate | null // overtime worked out from hours only
}

export interface InputsSummary {
  earnings: string // everything earned
  taxableEarnings: string // the part of it tax is worked out on
  nonTaxableEarnings: string
  grossReductions: string // unpaid leave: takes off gross pay, and so off taxable pay too
  deductions: string // taken off after tax
}

type InputLike = Pick<PayrollInputDto, 'kind' | 'amount' | 'isTaxable'>

// Adds up a list of inputs, exactly (whole cents, never floating point)
export function summarizeInputs(inputs: InputLike[]): InputsSummary {
  const earnings = inputs.filter((i) => isEarningKind(i.kind))
  return {
    earnings: sumMoney(earnings.map((i) => i.amount)),
    taxableEarnings: sumMoney(earnings.filter((i) => i.isTaxable).map((i) => i.amount)),
    nonTaxableEarnings: sumMoney(earnings.filter((i) => !i.isTaxable).map((i) => i.amount)),
    grossReductions: sumMoney(inputs.filter((i) => isGrossReductionKind(i.kind)).map((i) => i.amount)),
    deductions: sumMoney(inputs.filter((i) => i.kind === 'DEDUCTION').map((i) => i.amount)),
  }
}