import { REPORTS, REPORT_KINDS, canViewReport, type ReportKind, type UserRole } from '@payroll/contracts'

export type TableKind = Exclude<ReportKind, 'p9'>
export const TABLE_KINDS = REPORT_KINDS.filter((kind): kind is TableKind => kind !== 'p9')
export const isTableKind = (value: string): value is TableKind => (TABLE_KINDS as readonly string[]).includes(value)

// The reports this person may open for a run, in the order they are listed
export const reportsFor = (role: UserRole): { kind: TableKind; label: string; description: string }[] =>
  TABLE_KINDS.filter((kind) => canViewReport(role, kind)).map((kind) => ({ kind, label: REPORTS[kind].label, description: REPORTS[kind].description }))

// The year for a P9: the one asked for if it makes sense, otherwise this year
export function p9Year(asked: string | undefined, now: Date = new Date()): { year: string; valid: boolean } {
  const thisYear = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric' }).format(now)
  if (asked === undefined) return { year: thisYear, valid: true }
  const ok = /^\d{4}$/.test(asked) && Number(asked) >= 2000 && Number(asked) <= 2100
  return ok ? { year: asked, valid: true } : { year: thisYear, valid: false }
}