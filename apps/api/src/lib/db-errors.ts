// The database refuses some things with a rule of its own (a constraint). Prisma does not know about the
// ones we add by hand in migrations, so the refusal arrives wrapped in a driver error. This looks for the
// constraint's name (or PostgreSQL's code for it) anywhere inside, so the app can turn it into a friendly message.
export function violatesConstraint(error: unknown, constraintName: string, sqlState?: string): boolean {
  const text = [(error as Error)?.message, JSON.stringify(error, Object.getOwnPropertyNames(Object(error)))].join(' ')
  return text.includes(constraintName) || (sqlState !== undefined && text.includes(sqlState))
}