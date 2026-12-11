import type { EmploymentStatus } from '@payroll/contracts'

export interface StatusTransition {
  to: EmploymentStatus
  label: string
  needsDate?: boolean // termination needs a date to be chosen
}

// What can happen to an employee next, depending on where they are now.
// Termination is a one-way door except for reinstating, so it is the only one that asks for a date.
export function availableTransitions(status: EmploymentStatus): StatusTransition[] {
  switch (status) {
    case 'ACTIVE':
      return [
        { to: 'ON_LEAVE', label: 'Put on leave' },
        { to: 'TERMINATED', label: 'Terminate…', needsDate: true },
      ]
    case 'ON_LEAVE':
      return [
        { to: 'ACTIVE', label: 'Return from leave' },
        { to: 'TERMINATED', label: 'Terminate…', needsDate: true },
      ]
    case 'TERMINATED':
      return [{ to: 'ACTIVE', label: 'Reinstate' }]
  }
}

// The API insists that only terminated employees have a termination date, so every other status
// clears it. That is also what makes "reinstate" work: status and date change together.
export function statusChangeBody(to: EmploymentStatus, terminationDate: string) {
  return to === 'TERMINATED' ? { status: to, terminationDate } : { status: to, terminationDate: null }
}
