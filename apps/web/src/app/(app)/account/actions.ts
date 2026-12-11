'use server'

import { revalidatePath } from 'next/cache'
import type { LoginResponse } from '@payroll/contracts'
import { changePasswordSchema } from '@payroll/validation'
import { apiRequest } from '../../../lib/api'
import { fieldErrors, saved, stateFromApiFailure, type FormState } from '../../../lib/forms'
import { setSessionToken } from '../../../lib/session'

// A public endpoint, like every Server Action. The API only ever changes the password of the user
// who is logged in. Passwords are checked and passed on here, and never put back into anything
// returned to the browser.
export async function changePasswordAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const currentPassword = String(formData.get('currentPassword') ?? '')
  const newPassword = String(formData.get('newPassword') ?? '')
  const confirmPassword = String(formData.get('confirmPassword') ?? '')

  const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword })
  const problems = parsed.success ? {} : fieldErrors(parsed.error.issues)

  // Only mention a mismatch once the new password itself is fine, so there is one thing to fix at a time
  if (!problems.newPassword && confirmPassword !== newPassword) {
    problems.confirmPassword = 'The two new passwords do not match'
  }
  if (!parsed.success || Object.keys(problems).length > 0) return { fieldErrors: problems }

  const result = await apiRequest<LoginResponse>('/auth/change-password', { method: 'POST', body: parsed.data })
  if (!result.ok) return stateFromApiFailure(result)

  // The change ended every older login, including this browser's own. The API sent back a fresh
  // one: swap it in, and the user stays signed in.
  await setSessionToken(result.data.accessToken, result.data.expiresInSeconds)
  revalidatePath('/account')
  return saved('Your password was changed. Any other devices were signed out.')
}