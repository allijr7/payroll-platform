// What to tell a person when the API said no. A 400 carries the specific reason in its details ("Wanjiru
// Kamau was hired on 2026-01-15, after 2025-12"), which says far more than the generic "Invalid request".
export function failureMessage(failure: { status: number; error: { message: string; details?: unknown } }): string {
  if (failure.status === 0) return 'The server cannot be reached right now.'
  const first = Array.isArray(failure.error.details) ? (failure.error.details[0] as { message?: unknown } | undefined)?.message : undefined
  return typeof first === 'string' ? first : failure.error.message
}