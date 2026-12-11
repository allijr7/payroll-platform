'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { updateEmployeeSchema } from '@payroll/validation'
import { apiRequest } from '../../../../../lib/api'
import { readValues, toUpdateInput, withRequiredMessages } from '../../../../../lib/employee-form'
import { fieldErrors, stateFromApiFailure, type FormState } from '../../../../../lib/forms'

// A public endpoint, like every Server Action. The API checks the user's permission again.
export async function updateEmployeeAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = readValues(formData)
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return { error: 'This employee could not be found.', values }

  // Only the fields on the form are read, so a request cannot slip in a status, an organization or a role
  const parsed = updateEmployeeSchema.safeParse(toUpdateInput(values))
  const problems = withRequiredMessages(values, parsed.success ? {} : fieldErrors(parsed.error.issues))
  if (!parsed.success || Object.keys(problems).length > 0) {
    return { error: 'Please correct the highlighted fields.', fieldErrors: problems, values }
  }

  const result = await apiRequest(`/employees/${id.data}`, { method: 'PATCH', body: parsed.data })
  if (!result.ok) {
    const state = stateFromApiFailure(result, values)
    return state.fieldErrors && !state.error ? { ...state, error: 'Please correct the highlighted fields.' } : state
  }

  revalidatePath('/employees')
  revalidatePath(`/employees/${id.data}`)
  redirect(`/employees/${id.data}?saved=1`)
}
