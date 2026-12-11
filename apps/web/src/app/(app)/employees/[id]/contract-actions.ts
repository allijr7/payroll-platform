'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createContractSchema, updateContractSchema } from '@payroll/validation'
import { apiRequest } from '../../../../lib/api'
import { readContractValues, toCreateContractInput, toUpdateContractInput } from '../../../../lib/contract-form'
import { fieldErrors, saved, stateFromApiFailure, type FormState } from '../../../../lib/forms'

// Public endpoints, like every Server Action. The API checks the user's permission again, and it is the
// API that guarantees contracts never overlap.

export async function createContractAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const employeeId = z.uuid().safeParse(formData.get('employeeId'))
  if (!employeeId.success) return { error: 'This employee could not be found.' }

  const values = readContractValues(formData)
  const parsed = createContractSchema.safeParse(toCreateContractInput(values))
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const result = await apiRequest(`/employees/${employeeId.data}/contracts`, { method: 'POST', body: parsed.data })
  if (!result.ok) return stateFromApiFailure(result, values)

  revalidatePath(`/employees/${employeeId.data}`)
  return saved('Contract added.')
}

export async function updateContractAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const employeeId = z.uuid().safeParse(formData.get('employeeId'))
  const contractId = z.uuid().safeParse(formData.get('contractId'))
  if (!employeeId.success || !contractId.success) return { error: 'This contract could not be found.' }

  // Only the end date and the notes are read, whatever else the request contains
  const values = readContractValues(formData)
  const parsed = updateContractSchema.safeParse(toUpdateContractInput(values))
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const result = await apiRequest(`/employees/${employeeId.data}/contracts/${contractId.data}`, { method: 'PATCH', body: parsed.data })
  if (!result.ok) return stateFromApiFailure(result, values)

  revalidatePath(`/employees/${employeeId.data}`)
  return saved('Contract updated.')
}