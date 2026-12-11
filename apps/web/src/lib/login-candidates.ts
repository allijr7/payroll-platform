import type { UserSummary } from '@payroll/contracts'
import { ROLE_LABELS } from './format'

// Which user accounts can be linked to an employee: active ones that do not already belong to someone
export function availableLoginCandidates(users: UserSummary[]): UserSummary[] {
  return users
    .filter((user) => user.isActive && user.employee === null)
    .sort((a, b) => (a.email < b.email ? -1 : a.email > b.email ? 1 : 0))
}

export const candidateLabel = (user: Pick<UserSummary, 'email' | 'role'>) => `${user.email} (${ROLE_LABELS[user.role]})`
