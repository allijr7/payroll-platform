import { z } from 'zod'
import { BASIC_SALARY_NAME, PAY_ITEM_KINDS, isMoney, normalizeMoney } from '@payroll/contracts'

const dateSchema = z.iso.date('Use the format YYYY-MM-DD')

const yearsFromToday = (years: number) => {
  const d = new Date()
  d.setUTCFullYear(d.getUTCFullYear() + years)
  return d.toISOString().slice(0, 10)
}

// A date a pay item can start on: backdating is allowed (back pay happens), decades ahead is a typo.
// abort: true stops at the first problem, so a badly typed date gets one message, not two.
const effectiveFromSchema = z.string('Start date is required').pipe(
  z
    .iso.date({ error: 'Use the format YYYY-MM-DD', abort: true })
    .refine((value) => value >= '1970-01-01' && value <= yearsFromToday(2), 'Start date must be between 1970 and two years from now'),
)

// An amount may arrive as text ("85000.50", what a form sends) or as a JSON number (85000.5).
// Either way it leaves as exact text with two decimals. A number such as 0.30000000000000004, the
// leftover of floating-point arithmetic, is refused rather than quietly rounded.
export const amountSchema = z
  .preprocess((value) => (typeof value === 'number' ? String(value) : value), z.string('Amount is required').trim())
  .pipe(z.string().refine(isMoney, 'Enter an amount such as 50000 or 50000.50 (at most 2 decimals)'))
  .transform(normalizeMoney)
  .refine((amount) => amount !== '0.00', 'Amount must be more than zero')

const nameSchema = z
  .string('Name is required')
  .trim()
  .min(1, 'Name is required')
  .max(60, 'Name is too long')
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} &/.'()%-]*$/u, "Name may only contain letters, numbers, spaces and & / . ' ( ) % -")

const isReserved = (name: string) => name.trim().toLowerCase() === BASIC_SALARY_NAME.toLowerCase()

export const createPayItemSchema = z
  .object({
    kind: z.enum(PAY_ITEM_KINDS, 'Choose what kind of pay item this is'),
    name: nameSchema.optional(),
    amount: amountSchema,
    isTaxable: z.boolean().optional(),
    effectiveFrom: effectiveFromSchema,
    effectiveTo: dateSchema.nullable().optional(), // null and missing both mean "until further notice"
  })
  .superRefine((value, ctx) => {
    const problem = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })

    if (value.kind !== 'BASIC_SALARY') {
      if (!value.name) problem('name', 'Give this item a name')
      else if (isReserved(value.name)) problem('name', `"${BASIC_SALARY_NAME}" is reserved for the basic salary`)
    }
    if (value.effectiveTo && value.effectiveTo < value.effectiveFrom) problem('effectiveTo', 'The end date cannot be before the start date')
  })
  // Fill in what the rules decide, so the rest of the system never has to guess:
  // basic salary always has its reserved name; allowances count as taxable unless said otherwise;
  // a deduction is never "taxable".
  .transform((value) => ({
    kind: value.kind,
    name: value.kind === 'BASIC_SALARY' ? BASIC_SALARY_NAME : (value.name as string),
    amount: value.amount,
    isTaxable: value.kind === 'DEDUCTION' ? false : (value.isTaxable ?? true),
    effectiveFrom: value.effectiveFrom,
    effectiveTo: value.effectiveTo ?? null,
  }))
export type CreatePayItemInput = z.infer<typeof createPayItemSchema>

// A raise (or a change of any amount): from this day, this is the new amount
export const revisePayItemSchema = z.object({
  amount: amountSchema,
  effectiveFrom: effectiveFromSchema,
})
export type RevisePayItemInput = z.infer<typeof revisePayItemSchema>

// Ending an item, or moving its end date. null removes the end date again.
export const endPayItemSchema = z.object({
  effectiveTo: z.string('Give an end date, or null to remove it').pipe(dateSchema).nullable(),
})
export type EndPayItemInput = z.infer<typeof endPayItemSchema>

export const payOnSchema = z.object({ on: dateSchema.optional() })