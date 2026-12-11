'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createUserSchema, updateUserSchema } from '@payroll/validation'
import { apiRequest } from '../../../lib/api'
import { fieldErrors, saved, stateFromApiFailure, type FormState } from '../../../lib/forms'

// A public endpoint, like every Server Action. The API checks the administrator's permission again.
// The password is read, checked and sent on, and is NEVER put back into anything returned to the browser.
export async function createUserAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = { email: String(formData.get('email') ?? ''), role: String(formData.get('role') ?? '') }
  const password = String(formData.get('password') ?? '')

  const parsed = createUserSchema.safeParse({ ...values, password })
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values }

  const result = await apiRequest('/users', { method: 'POST', body: parsed.data })
  if (!result.ok) {
    // "A user with this email already exists" belongs next to the email box
    if (result.status === 409) return { fieldErrors: { email: result.error.message }, values }
    return stateFromApiFailure(result, values)
  }

  revalidatePath('/users')
  return saved(`${parsed.data.email} can now sign in.`)
} 

const CHOOSE_ROLE = 'Choose a role'

// Changing a role changes what a person can do the next time they open a page: the API reads the
// role from the database on every request, so there is no need for them to sign in again.
export async function changeRoleAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return { error: 'This user could not be found.' }

  const parsed = updateUserSchema.safeParse({ role: formData.get('role') ?? undefined })
  if (!parsed.success || !parsed.data.role) return { fieldErrors: { role: CHOOSE_ROLE } }

  // The body is built from the role alone, so nothing else about the user can be changed through here
  const result = await apiRequest(`/users/${id.data}`, { method: 'PATCH', body: { role: parsed.data.role } })
  if (!result.ok) return stateFromApiFailure(result)

  revalidatePath('/users')
  return saved()
}

// Deactivating cuts a person off at once: their next request is refused, even with a login that is still valid.
export async function setUserActiveAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return { error: 'This user could not be found.' }
  const isActive = formData.get('isActive') === 'true'

  const result = await apiRequest(`/users/${id.data}`, { method: 'PATCH', body: { isActive } })
  if (!result.ok) return stateFromApiFailure(result)

  revalidatePath('/users')
  return saved()
}
