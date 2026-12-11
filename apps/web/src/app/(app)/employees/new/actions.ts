'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { EmployeeDto } from '@payroll/contracts'
import { createEmployeeSchema } from '@payroll/validation'
import { apiRequest } from '../../../../lib/api'
import { readValues, toEmployeeInput } from '../../../../lib/employee-form'
import { fieldErrors, stateFromApiFailure, type FormState } from '../../../../lib/forms'

// A public endpoint, like every Server Action. The API checks the user's permission again.
export async function createEmployeeAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = readValues(formData)

  const parsed = createEmployeeSchema.safeParse(toEmployeeInput(values))
  if (!parsed.success) {
    return { error: 'Please correct the highlighted fields.', fieldErrors: fieldErrors(parsed.error.issues), values }
  }

  const result = await apiRequest<{ employee: EmployeeDto }>('/employees', { method: 'POST', body: parsed.data })
  if (!result.ok) {
    const state = stateFromApiFailure(result, values)
    // Field-level problems (such as a duplicate KRA PIN) deserve the same banner as our own checks
    return state.fieldErrors && !state.error ? { ...state, error: 'Please correct the highlighted fields.' } : state
  }

  revalidatePath('/employees')
  // redirect() works by throwing, so it must stay outside any try/catch
  redirect(`/employees?added=${encodeURIComponent(result.data.employee.employeeNumber)}`)
}
