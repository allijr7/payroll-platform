'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { EMPLOYMENT_STATUSES } from '@payroll/contracts'
import { updateEmployeeSchema } from '@payroll/validation'
import { apiRequest } from '../../../../lib/api'
import { statusChangeBody } from '../../../../lib/employee-status'
import { fieldErrors, saved, stateFromApiFailure, type FormState } from '../../../../lib/forms'

// A public endpoint, like every Server Action. The API checks the user's permission again.
// The request body is built here from three fields only (id, status, terminationDate), so nothing
// else about the employee can be changed through this action.
export async function changeStatusAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return { error: 'This employee could not be found.' }

  const status = z.enum(EMPLOYMENT_STATUSES).safeParse(formData.get('status'))
  if (!status.success) return { error: 'That is not a valid status.' }

  const terminationDate = String(formData.get('terminationDate') ?? '').trim()
  const values = { terminationDate }
  if (status.data === 'TERMINATED' && terminationDate === '') {
    return { fieldErrors: { terminationDate: 'Termination date is required' }, values }
  }

  const parsed = updateEmployeeSchema.safeParse(statusChangeBody(status.data, terminationDate))
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const result = await apiRequest(`/employees/${id.data}`, { method: 'PATCH', body: parsed.data })
  if (!result.ok) return stateFromApiFailure(result, values)

  revalidatePath('/employees')
  revalidatePath(`/employees/${id.data}`)
  return saved()
}

// Linking or unlinking a login gives or removes a person's access to the system. The API requires
// both the employee-write and the user-management permission, so in practice only administrators can.
export async function linkLoginAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return { error: 'This employee could not be found.' }

  const userId = String(formData.get('userId') ?? '').trim()
  const values = { userId }
  if (userId === '') return { fieldErrors: { userId: 'Choose a user account to link' }, values }
  if (!z.uuid().safeParse(userId).success) return { fieldErrors: { userId: 'That is not a valid user account' }, values }

  const result = await apiRequest(`/employees/${id.data}/login`, { method: 'PUT', body: { userId } })
  if (!result.ok) return stateFromApiFailure(result, values)

  revalidatePath(`/employees/${id.data}`)
  return saved()
}

export async function unlinkLoginAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return { error: 'This employee could not be found.' }

  const result = await apiRequest(`/employees/${id.data}/login`, { method: 'DELETE' })
  if (!result.ok) return stateFromApiFailure(result)

  revalidatePath(`/employees/${id.data}`)
  return saved()
}
