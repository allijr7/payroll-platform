// What a form sends back to the page after a Server Action ran
export interface FormState {
  error?: string
  fieldErrors?: Record<string, string>
  values?: Record<string, string> // what the user typed, so it is not lost after an error
  ok?: number // set to a timestamp after a successful save, so the page can react to it
  message?: string // what to tell the user after a successful save
}

export const saved = (message?: string): FormState => ({ ok: Date.now(), ...(message && { message }) })

// The first message for each field. Works for Zod issues and for the API's validation details.
export function fieldErrors(issues: { path: PropertyKey[] | string; message: string }[]): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const issue of issues) {
    const field = typeof issue.path === 'string' ? issue.path : String(issue.path[0] ?? '')
    if (field && !errors[field]) errors[field] = issue.message
  }
  return errors
}

interface ApiFailure {
  status: number
  error: { code: string; message: string; details?: unknown }
}

// Turns an API failure into something to show next to a form
export function stateFromApiFailure({ status, error }: ApiFailure, values?: Record<string, string>): FormState {
  if (status === 0) return { error: 'The server could not be reached. Please try again.', values }
  if (status === 401) return { error: 'Your session has ended. Please sign in again.', values }
  if (status === 403) return { error: 'You do not have permission to do this.', values }

  const details = Array.isArray(error.details)
    ? (error.details as { path?: unknown; message?: unknown }[]).filter(
        (d): d is { path: string; message: string } => typeof d.path === 'string' && typeof d.message === 'string',
      )
    : []
  const errors = fieldErrors(details)
  if (Object.keys(errors).length > 0) {
    return { fieldErrors: errors, error: status === 409 ? error.message : undefined, values }
  }
  if (status >= 500) return { error: 'Something went wrong on our side. Please try again.', values }
  return { error: error.message, values }
}
