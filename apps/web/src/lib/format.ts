import type { ContractType, EmploymentStatus, RangeStatus, UserRole } from '@payroll/contracts'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

// "2026-01-15" -> "15 Jan 2026". Built by hand rather than with Intl, because Intl spells some months
// differently depending on the Node version ("Sept" vs "Sep"), and a date on a payslip must not
// change with the computer it was produced on. No Date object either, so no time-zone surprises.
export function formatDate(value: string | null): string {
  if (!value) return '—'
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined
  if (!match || !month) return value // not a date we understand: show it as it is rather than guess
  return `${Number(match[3])} ${month} ${match[1]}`
}

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Administrator',
  HR_OFFICER: 'HR Officer',
  PAYROLL_OFFICER: 'Payroll Officer',
  APPROVER: 'Approver',
  EMPLOYEE: 'Employee',
}

export const STATUS_LABELS: Record<EmploymentStatus, string> = {
  ACTIVE: 'Active',
  ON_LEAVE: 'On leave',
  TERMINATED: 'Terminated',
}

export const STATUS_VARIANTS: Record<EmploymentStatus, 'success' | 'warning' | 'muted'> = {
  ACTIVE: 'success',
  ON_LEAVE: 'warning',
  TERMINATED: 'muted',
}

// A plain-language summary of each role, for the people who hand them out
export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  ADMIN: 'Full access: users, organization, departments, employees, audit log and everything below.',
  HR_OFFICER: 'Manages employees, departments, pay settings and payroll inputs. Cannot run payroll.',
  PAYROLL_OFFICER: 'Prepares and runs payroll, enters payroll inputs, reads any payslip. Cannot change anyone’s pay settings.',
  APPROVER: 'Reviews and approves payroll runs. Cannot prepare them.',
  EMPLOYEE: 'Sees only their own payslips.',
}

export const CONTRACT_TYPE_LABELS: Record<ContractType, string> = {
  PERMANENT: 'Permanent',
  FIXED_TERM: 'Fixed-term',
  CASUAL: 'Casual',
  INTERN: 'Internship',
}

export const RANGE_STATUS_LABELS: Record<RangeStatus, string> = {
  ACTIVE: 'Active',
  UPCOMING: 'Upcoming',
  ENDED: 'Ended',
}

export const RANGE_STATUS_VARIANTS: Record<RangeStatus, 'success' | 'default' | 'muted'> = {
  ACTIVE: 'success',
  UPCOMING: 'default',
  ENDED: 'muted',
}
