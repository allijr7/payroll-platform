'use server'

import { redirect } from 'next/navigation'
import type { LoginResponse } from '@payroll/contracts'
import { apiRequest } from '../../lib/api'
import { attemptLogin, type LoginFormState } from '../../lib/login'
import { clearSessionToken, setSessionToken } from '../../lib/session'

export async function loginAction(_previous: LoginFormState, formData: FormData): Promise<LoginFormState> {
  const attempt = await attemptLogin(formData, (path, body) => apiRequest<LoginResponse>(path, { method: 'POST', body }))
  if ('state' in attempt) return attempt.state

  await setSessionToken(attempt.session.token, attempt.session.expiresInSeconds)
  redirect('/')
}

export async function logoutAction() {
  await clearSessionToken()
  redirect('/login')
}
