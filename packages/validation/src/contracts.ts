import { z } from 'zod'
import { CONTRACT_TYPES } from '@payroll/contracts'

const dateSchema = z.iso.date('Use the format YYYY-MM-DD')

const yearsFromToday = (years: number) => {
  const d = new Date()
  d.setUTCFullYear(d.getUTCFullYear() + years)
  return d.toISOString().slice(0, 10)
}

// Contracts can be set up a little ahead of time, but not decades
// abort: true means "if the format is wrong, stop here", so a badly typed date gets one message, not two
const startDateSchema = z.string('Start date is required').pipe(
  z
    .iso.date({ error: 'Use the format YYYY-MM-DD', abort: true })
    .refine((value) => value >= '1970-01-01' && value <= yearsFromToday(2), 'Start date must be between 1970 and two years from now'),
)

const notesSchema = z.string().trim().max(500, 'Notes can be at most 500 characters')

export const createContractSchema = z
  .object({
    contractType: z.enum(CONTRACT_TYPES, 'Choose a contract type'),
    startDate: startDateSchema,
    endDate: dateSchema.optional(),
    notes: notesSchema.optional(),
  })
  .superRefine((value, ctx) => {
    const problem = (message: string) => ctx.addIssue({ code: 'custom', path: ['endDate'], message })
    if (value.contractType === 'PERMANENT' && value.endDate) problem('A permanent contract has no end date')
    if (value.contractType === 'FIXED_TERM' && !value.endDate) problem('A fixed-term contract needs an end date')
    if (value.contractType === 'INTERN' && !value.endDate) problem('An internship needs an end date')
    if (value.endDate && value.endDate < value.startDate) problem('The end date cannot be before the start date')
  })
export type CreateContractInput = z.infer<typeof createContractSchema>

// Only the end date and the notes can change. Anything else means a new contract, so the history stays true.
// null clears a field; leaving it out leaves it unchanged.
export const updateContractSchema = z
  .object({
    endDate: dateSchema.nullable().optional(),
    notes: notesSchema.nullable().optional(),
  })
  .refine((value) => value.endDate !== undefined || value.notes !== undefined, {
    message: 'Provide an end date or notes to change',
  })
export type UpdateContractInput = z.infer<typeof updateContractSchema>