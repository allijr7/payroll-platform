'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createPayrollInputSchema, updatePayrollInputSchema } from '@payroll/validation'
import { apiRequest } from '../../../lib/api'
import { fieldErrors, saved, stateFromApiFailure, type FormState } from '../../../lib/forms'
import { CREATE_INPUT_FIELDS, readInputValues, toCreateInputBody, toUpdateInputBody } from '../../../lib/payroll-input-form'

// Public endpoints, like every Server Action. The API checks the user's permission again (HR, payroll
// officers and administrators only), and it is the API that works out overtime and unpaid leave.

export async function createPayrollInputAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = readInputValues(formData, CREATE_INPUT_FIELDS)
  // An unticked checkbox is simply absent from the form, so "present" means ticked
  const isTaxable = formData.get('isTaxable') !== null
  const kept = { ...values, isTaxable: isTaxable ? 'on' : '' } // what to show again after a mistake

  const parsed = createPayrollInputSchema.safeParse(toCreateInputBody(values, isTaxable))
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values: kept }

  const result = await apiRequest('/payroll-inputs', { method: 'POST', body: parsed.data })
  if (!result.ok) return stateFromApiFailure(result, kept)

  revalidatePath('/payroll-inputs')
  return saved('Input added.')
}

export async function updatePayrollInputAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return { error: 'This input could not be found.' }

  const values = readInputValues(formData, ['amount', 'description'])
  const parsed = updatePayrollInputSchema.safeParse(
    toUpdateInputBody({ amount: values.amount!, description: values.description! }, { shown: formData.get('taxableShown') === '1', checked: formData.get('isTaxable') !== null }),
  )
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const result = await apiRequest(`/payroll-inputs/${id.data}`, { method: 'PATCH', body: parsed.data })
  if (!result.ok) return stateFromApiFailure(result, values)

  revalidatePath('/payroll-inputs')
  return saved('Input updated.')
}

export async function deletePayrollInputAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return { error: 'This input could not be found.' }

  const result = await apiRequest(`/payroll-inputs/${id.data}`, { method: 'DELETE' })
  if (!result.ok) return stateFromApiFailure(result)

  revalidatePath('/payroll-inputs')
  return saved('Input deleted.')
}