'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createPayItemSchema, endPayItemSchema, revisePayItemSchema } from '@payroll/validation'
import { apiRequest } from '../../../../lib/api'
import { fieldErrors, saved, stateFromApiFailure, type FormState } from '../../../../lib/forms'
import {
  CREATE_PAY_FIELDS,
  REVISE_PAY_FIELDS,
  readPayValues,
  toCreatePayInput,
  toEndPayInput,
  toRevisePayInput,
} from '../../../../lib/pay-form'

// Public endpoints, like every Server Action. The API checks the user's permission again (only HR and
// administrators may change pay), and it is the API that guarantees an item never applies twice on a day.

export async function createPayItemAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const employeeId = z.uuid().safeParse(formData.get('employeeId'))
  if (!employeeId.success) return { error: 'This employee could not be found.' }

  const values = readPayValues(formData, CREATE_PAY_FIELDS)
  // An unticked checkbox is simply absent from the form, so "present" means ticked
  const isTaxable = formData.get('isTaxable') !== null
  const parsed = createPayItemSchema.safeParse(toCreatePayInput(values, isTaxable))
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values: { ...values, isTaxable: isTaxable ? 'on' : '' } }

  const result = await apiRequest(`/employees/${employeeId.data}/pay-items`, { method: 'POST', body: parsed.data })
  if (!result.ok) return stateFromApiFailure(result, { ...values, isTaxable: isTaxable ? 'on' : '' })

  revalidatePath(`/employees/${employeeId.data}`)
  return saved('Pay item added.')
}

export async function revisePayItemAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const employeeId = z.uuid().safeParse(formData.get('employeeId'))
  const itemId = z.uuid().safeParse(formData.get('itemId'))
  if (!employeeId.success || !itemId.success) return { error: 'This pay item could not be found.' }

  const values = readPayValues(formData, REVISE_PAY_FIELDS)
  const parsed = revisePayItemSchema.safeParse(toRevisePayInput(values))
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const result = await apiRequest(`/employees/${employeeId.data}/pay-items/${itemId.data}/revise`, { method: 'POST', body: parsed.data })
  if (!result.ok) return stateFromApiFailure(result, values)

  revalidatePath(`/employees/${employeeId.data}`)
  return saved('Amount changed.')
}

export async function endPayItemAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const employeeId = z.uuid().safeParse(formData.get('employeeId'))
  const itemId = z.uuid().safeParse(formData.get('itemId'))
  if (!employeeId.success || !itemId.success) return { error: 'This pay item could not be found.' }

  const values = readPayValues(formData, ['effectiveTo'])
  const parsed = endPayItemSchema.safeParse(toEndPayInput(values))
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const result = await apiRequest(`/employees/${employeeId.data}/pay-items/${itemId.data}`, { method: 'PATCH', body: parsed.data })
  if (!result.ok) return stateFromApiFailure(result, values)

  revalidatePath(`/employees/${employeeId.data}`)
  return saved('End date saved.')
}