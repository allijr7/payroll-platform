import { z } from 'zod'
import { KINDS_NEEDING_A_DESCRIPTION, OVERTIME_RATES, PAYROLL_INPUT_KINDS, periodOf } from '@payroll/contracts'
import { amountSchema } from './pay-items'

const monthAhead = (months: number) => {
  const d = new Date()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  return periodOf(d.toISOString().slice(0, 10))
}

// "2026-10". Inputs can be entered a little ahead of time, but not years ahead (that is a typo).
// abort: true stops at a bad format, so it gets one message and is not also measured against the range.
export const periodSchema = z.string('Choose a month').pipe(
  z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: 'Use the format YYYY-MM', abort: true })
    .refine((value) => value >= '2000-01' && value <= monthAhead(12), 'Choose a month between 2000 and a year from now'),
)

const descriptionSchema = z.string().trim().max(120, 'The description can be at most 120 characters')

// Hours or days: a number with at most 2 decimals, as text or as a JSON number. How big it may be depends
// on the kind (hours for overtime, days for unpaid leave), so that is checked below with the kind in hand.
const quantitySchema = z
  .preprocess((value) => (typeof value === 'number' ? String(value) : value), z.string('Enter a number').trim())
  .pipe(z.string().regex(/^\d{1,3}(\.\d{1,2})?$/, 'Enter a number with at most 2 decimals, such as 7.5'))

const hundredths = (text: string) => {
  const [whole = '0', fraction = ''] = text.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}
const twoDecimals = (text: string) => `${Math.floor(hundredths(text) / 100)}.${String(hundredths(text) % 100).padStart(2, '0')}`

const given = (value: unknown) => value !== undefined && value !== null

export const createPayrollInputSchema = z
  .object({
    employeeId: z.uuid('Choose an employee'),
    period: periodSchema,
    kind: z.enum(PAYROLL_INPUT_KINDS, 'Choose what kind of input this is'),
    description: descriptionSchema.nullable().optional(),
    amount: amountSchema.nullable().optional(),
    quantity: quantitySchema.nullable().optional(), // overtime hours, or unpaid-leave days
    overtimeRate: z.enum(OVERTIME_RATES, 'Choose the overtime rate').nullable().optional(),
    isTaxable: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    const problem = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
    const { kind } = value

    if (KINDS_NEEDING_A_DESCRIPTION.includes(kind) && !value.description) problem('description', 'Say what this is for')

    if (kind === 'OVERTIME') {
      // Overtime is either worked out from hours and a rate, or entered as a plain amount (a lump sum)
      if (given(value.amount) && (given(value.quantity) || given(value.overtimeRate))) {
        problem('amount', 'Give either an amount, or hours and a rate: not both')
      } else if (!given(value.amount)) {
        if (!given(value.quantity)) problem('quantity', 'Enter the hours worked, or an amount')
        if (!given(value.overtimeRate)) problem('overtimeRate', 'Choose the overtime rate')
      }
      if (given(value.quantity)) {
        const h = hundredths(value.quantity as string)
        if (h <= 0 || h > 30000) problem('quantity', 'Hours must be more than 0 and at most 300')
      }
    } else if (kind === 'UNPAID_LEAVE') {
      // Unpaid leave is always worked out from the days, so there is no amount to type
      if (!given(value.quantity)) problem('quantity', 'Enter the number of days')
      else {
        const d = hundredths(value.quantity as string)
        if (d < 50 || d > 3100 || d % 50 !== 0) problem('quantity', 'Days must be whole or half days, from 0.5 to 31')
      }
      if (given(value.amount)) problem('amount', 'The amount is worked out from the days')
      if (given(value.overtimeRate)) problem('overtimeRate', 'Only overtime has a rate')
    } else {
      if (!given(value.amount)) problem('amount', 'Amount is required')
      if (given(value.quantity)) problem('quantity', 'Only overtime and unpaid leave have hours or days')
      if (given(value.overtimeRate)) problem('overtimeRate', 'Only overtime has a rate')
    }
  })
  // Fill in what the rules decide, so the rest of the system never has to guess:
  // earnings are taxable unless said otherwise, while deductions and unpaid leave never are.
  .transform((value) => ({
    employeeId: value.employeeId,
    period: value.period,
    kind: value.kind,
    description: value.description || null,
    amount: value.amount ?? null, // null means "work it out from the hours or days"
    quantity: value.quantity ? twoDecimals(value.quantity) : null,
    overtimeRate: value.kind === 'OVERTIME' && given(value.quantity) ? (value.overtimeRate ?? null) : null,
    isTaxable: value.kind === 'DEDUCTION' || value.kind === 'UNPAID_LEAVE' ? false : (value.isTaxable ?? true),
  }))
export type CreatePayrollInputInput = z.infer<typeof createPayrollInputSchema>

// Only these can change. The employee, month, kind, hours and days are part of what the input IS: to
// change one, delete the input and add a new one. null clears the description; leaving a field out
// leaves it alone. (An amount that was worked out from hours can still be corrected by hand here.)
export const updatePayrollInputSchema = z
  .object({
    description: descriptionSchema.nullable().optional(),
    amount: amountSchema.optional(),
    isTaxable: z.boolean().optional(),
  })
  .refine((value) => value.description !== undefined || value.amount !== undefined || value.isTaxable !== undefined, {
    message: 'Provide something to change',
  })
export type UpdatePayrollInputInput = z.infer<typeof updatePayrollInputSchema>

export const listPayrollInputsQuerySchema = z.object({
  period: periodSchema,
  employeeId: z.uuid('Choose an employee').optional(),
})