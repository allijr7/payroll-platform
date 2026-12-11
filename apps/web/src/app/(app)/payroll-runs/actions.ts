'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createPayrollRunSchema, runReasonSchema } from '@payroll/validation'
import { apiRequest } from '../../../lib/api'
import { fieldErrors, saved, stateFromApiFailure, type FormState } from '../../../lib/forms'

// Public endpoints, like every Server Action. The API decides who may do what (payroll officers prepare,
// approvers approve and finalize, and nobody approves what they prepared): these only pass the request on and
// turn the answer into something a person can read.

export async function startRunAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = { period: String(formData.get('period') ?? '') }
  // An empty box means "nothing chosen", which the rules answer with "Choose a month"
  const parsed = createPayrollRunSchema.safeParse({ period: values.period.trim() || undefined })
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const result = await apiRequest<{ run: { id: string } }>('/payroll-runs', { method: 'POST', body: parsed.data })
  if (!result.ok) return stateFromApiFailure(result, values)

  revalidatePath('/payroll-runs')
  redirect(`/payroll-runs/${result.data.run.id}`) // straight to the new run
}

// The steps that need nothing but the run itself
async function step(formData: FormData, action: 'calculate' | 'submit' | 'approve' | 'finalize', message: string): Promise<FormState> {
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return { error: 'This payroll run could not be found.' }

  const result = await apiRequest(`/payroll-runs/${id.data}/${action}`, { method: 'POST' })
  if (!result.ok) return stateFromApiFailure(result)

  revalidatePath(`/payroll-runs/${id.data}`)
  revalidatePath('/payroll-runs')
  return saved(message)
}

// The steps that must say why
async function stepWithReason(formData: FormData, action: 'reject' | 'cancel', message: string): Promise<FormState> {
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return { error: 'This payroll run could not be found.' }

  const values = { reason: String(formData.get('reason') ?? '') }
  const parsed = runReasonSchema.safeParse(values)
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const result = await apiRequest(`/payroll-runs/${id.data}/${action}`, { method: 'POST', body: parsed.data })
  if (!result.ok) return stateFromApiFailure(result, values)

  revalidatePath(`/payroll-runs/${id.data}`)
  revalidatePath('/payroll-runs')
  return saved(message)
}

export async function calculateRunAction(_previous: FormState, formData: FormData): Promise<FormState> {
  return step(formData, 'calculate', 'Calculated.')
}
export async function submitRunAction(_previous: FormState, formData: FormData): Promise<FormState> {
  return step(formData, 'submit', 'Submitted for approval.')
}
export async function approveRunAction(_previous: FormState, formData: FormData): Promise<FormState> {
  return step(formData, 'approve', 'Approved.')
}
export async function finalizeRunAction(_previous: FormState, formData: FormData): Promise<FormState> {
  return step(formData, 'finalize', 'Finalized.')
}
export async function rejectRunAction(_previous: FormState, formData: FormData): Promise<FormState> {
  return stepWithReason(formData, 'reject', 'Sent back.')
}
export async function cancelRunAction(_previous: FormState, formData: FormData): Promise<FormState> {
  return stepWithReason(formData, 'cancel', 'Cancelled.')
}