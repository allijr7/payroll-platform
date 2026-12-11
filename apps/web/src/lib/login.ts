import { loginSchema } from '@payroll/validation'
import type { LoginResponse } from '@payroll/contracts'

export interface LoginFormState {
  error?: string
  fieldErrors?: { email?: string; password?: string }
  email?: string // kept so the field is not cleared after an error
}

type Post = (
  path: string,
  body: unknown,
) => Promise<{ ok: true; data: LoginResponse } | { ok: false; status: number }>

export type LoginAttempt =
  | { state: LoginFormState }
  | { session: { token: string; expiresInSeconds: number } }

// All the login decisions live here, apart from cookies and redirects, so they can be unit-tested.
export async function attemptLogin(formData: FormData, post: Post): Promise<LoginAttempt> {
  const email = String(formData.get('email') ?? '')
  const parsed = loginSchema.safeParse({ email, password: String(formData.get('password') ?? '') })

  if (!parsed.success) {
    const fieldErrors: NonNullable<LoginFormState['fieldErrors']> = {}
    for (const issue of parsed.error.issues) {
      const field = issue.path[0]
      if ((field === 'email' || field === 'password') && !fieldErrors[field]) fieldErrors[field] = issue.message
    }
    return { state: { fieldErrors, email } }
  }

  const result = await post('/auth/login', parsed.data)
  if (result.ok) {
    return { session: { token: result.data.accessToken, expiresInSeconds: result.data.expiresInSeconds } }
  }

  const error =
    result.status === 401
      ? 'Invalid email or password.'
      : result.status === 0
        ? 'Could not reach the server. Please try again in a moment.'
        : 'Something went wrong. Please try again.'
  return { state: { error, email } }
}
