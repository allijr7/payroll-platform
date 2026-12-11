import {
  OVERTIME_MULTIPLIERS,
  summarizeInputs,
  type InputsSummary,
  type OvertimeRate,
  type PayrollInputDto,
  type PayrollInputKind,
} from '@payroll/contracts'

export const INPUT_KIND_LABELS: Record<PayrollInputKind, string> = {
  OVERTIME: 'Overtime',
  BONUS: 'Bonus',
  COMMISSION: 'Commission',
  EXTRA_EARNING: 'Extra earning',
  UNPAID_LEAVE: 'Unpaid leave',
  DEDUCTION: 'Deduction',
}

// "7.50" -> "7.5", "10.00" -> "10"
export const trimDecimals = (value: string): string => (value.includes('.') ? value.replace(/\.?0+$/, '') : value)

// "1.5" -> "1.5×", "2.0" -> "2×"
export const multiplierText = (rate: OvertimeRate): string => `${trimDecimals(OVERTIME_MULTIPLIERS[rate])}×`

export const OVERTIME_RATE_LABELS: Record<OvertimeRate, string> = {
  NORMAL: `Normal day (${multiplierText('NORMAL')})`,
  REST_DAY: `Rest day or holiday (${multiplierText('REST_DAY')})`,
}

// What to say next to the amount, so it is clear where the figure came from
export function describeInput(input: Pick<PayrollInputDto, 'kind' | 'description' | 'quantity' | 'overtimeRate'>): string {
  const parts: string[] = []
  if (input.kind === 'OVERTIME' && input.quantity && input.overtimeRate) {
    parts.push(`${trimDecimals(input.quantity)} hours at ${multiplierText(input.overtimeRate)}`)
  } else if (input.kind === 'OVERTIME') {
    parts.push('Fixed amount')
  } else if (input.kind === 'UNPAID_LEAVE' && input.quantity) {
    const days = trimDecimals(input.quantity)
    parts.push(`${days} ${days === '1' ? 'day' : 'days'}`)
  }
  if (input.description) parts.push(input.description)
  return parts.join(' · ')
}

export interface EmployeeInputs {
  employeeId: string
  employeeNumber: string
  employeeName: string
  inputs: PayrollInputDto[]
  summary: InputsSummary
}

// The API already sorts by employee number; this keeps that order and gathers each person's inputs
export function groupByEmployee(inputs: PayrollInputDto[]): EmployeeInputs[] {
  const groups = new Map<string, EmployeeInputs>()
  for (const input of inputs) {
    const group = groups.get(input.employeeId) ?? {
      employeeId: input.employeeId,
      employeeNumber: input.employeeNumber,
      employeeName: input.employeeName,
      inputs: [],
      summary: summarizeInputs([]),
    }
    group.inputs.push(input)
    groups.set(input.employeeId, group)
  }
  return [...groups.values()].map((group) => ({ ...group, summary: summarizeInputs(group.inputs) }))
}