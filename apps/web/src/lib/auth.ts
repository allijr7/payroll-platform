import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import type { AuthUser } from '@payroll/contracts'
import { apiRequest } from './api'

// The API is the authority on who the user is. cache() makes this one request per page render.
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const result = await apiRequest<{ user: AuthUser }>('/auth/me')
  if (result.ok) return result.data.user
  if (result.status === 401) return null
  // The API is down or broken: do NOT log the user out, show the error page instead
  throw new Error('The API is not available right now')
})

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser()
  if (!user) redirect('/session-expired')
  return user
}
