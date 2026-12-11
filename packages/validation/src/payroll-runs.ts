import { z } from 'zod'
import { PAYROLL_RUN_STATUSES } from '@payroll/contracts'
import { periodSchema } from './payroll-inputs'

// Starting a run: just the month. Who is in it is worked out from who was employed then.
export const createPayrollRunSchema = z.object({ period: periodSchema })
export type CreatePayrollRunInput = z.infer<typeof createPayrollRunSchema>

// Rejecting a run (sending it back) and cancelling it both need a reason that will be kept with the run
export const runReasonSchema = z.object({
  reason: z
    .string('Give a reason')
    .trim()
    .min(3, 'Give a reason of at least 3 characters')
    .max(300, 'The reason can be at most 300 characters'),
})
export type RunReasonInput = z.infer<typeof runReasonSchema>

export const listPayrollRunsQuerySchema = z.object({
  status: z.enum(PAYROLL_RUN_STATUSES, 'Choose a valid status').optional(),
  period: periodSchema.optional(),
})