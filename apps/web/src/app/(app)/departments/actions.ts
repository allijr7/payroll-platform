'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createDepartmentSchema } from '@payroll/validation'
import { apiRequest } from '../../../lib/api'
import { fieldErrors, saved, stateFromApiFailure, type FormState } from '../../../lib/forms'

// Server Actions are public endpoints: anyone can call them. They are safe because the API behind
// them checks the logged-in user's permission again on every request.

const nameOf = (formData: FormData) => String(formData.get('name') ?? '')

export async function createDepartmentAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = { name: nameOf(formData) }
  const parsed = createDepartmentSchema.safeParse(values)
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const result = await apiRequest('/departments', { method: 'POST', body: parsed.data })
  if (!result.ok) return stateFromApiFailure(result, values)

  revalidatePath('/departments')
  return saved()
}

export async function renameDepartmentAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = { name: nameOf(formData) }
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return { error: 'This department could not be found.', values }

  const parsed = createDepartmentSchema.safeParse(values)
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const result = await apiRequest(`/departments/${id.data}`, { method: 'PATCH', body: { name: parsed.data.name } })
  if (!result.ok) return stateFromApiFailure(result, values)

  revalidatePath('/departments')
  return saved()
}

export async function setDepartmentActiveAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return { error: 'This department could not be found.' }
  const isActive = formData.get('isActive') === 'true'

  const result = await apiRequest(`/departments/${id.data}`, { method: 'PATCH', body: { isActive } })
  if (!result.ok) return stateFromApiFailure(result)

  revalidatePath('/departments')
  return saved()
}
