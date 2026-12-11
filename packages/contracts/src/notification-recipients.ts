import { can } from './permissions'
import { USER_ROLES, type UserRole } from './roles'

// Who is told when something happens to a payroll run. Each notification goes to the people who have something to
// DO about it, and to nobody else:
//
//   RUN_SUBMITTED  a run is waiting for approval          -> everyone who may approve, except whoever prepared or
//                                                            submitted it (they may not approve their own run)
//   RUN_APPROVED   a run is approved and can be finalized -> everyone who may finalize, except whoever prepared or
//                                                            submitted it, and the approver who has just done it
//   RUN_SENT_BACK  a run needs changes                    -> whoever prepared and submitted it
//   PAYSLIP_READY  a run is finalized                     -> each employee who has a login (decided elsewhere:
//                                                            it depends on employees, not on roles)
export type RunNotificationPlan =
  | { kind: 'PAYSLIP_READY' }
  | { kind: 'RUN_SUBMITTED'; excludeUserIds: string[] }
  | { kind: 'RUN_APPROVED'; excludeUserIds: string[] }
  | { kind: 'RUN_SENT_BACK'; recipientUserIds: string[] }

export type WorkflowPlan = Exclude<RunNotificationPlan, { kind: 'PAYSLIP_READY' }>

// Which roles are worth asking the database about, so it never has to load every employee's login.
// (The final choice is made by selectRunRecipients, below.)
export function rolesToNotify(kind: WorkflowPlan['kind']): UserRole[] {
  if (kind === 'RUN_SUBMITTED') return USER_ROLES.filter((role) => can(role, 'payroll-run:approve'))
  if (kind === 'RUN_APPROVED') return USER_ROLES.filter((role) => can(role, 'payroll-run:finalize'))
  return [...USER_ROLES]
}

export interface PotentialRecipient {
  id: string
  role: UserRole
  isActive: boolean
}

// Who actually gets it. A person whose login has been switched off is never told anything, and nobody is told twice.
export function selectRunRecipients(plan: WorkflowPlan, users: PotentialRecipient[]): string[] {
  const active = users.filter((user) => user.isActive)
  let chosen: PotentialRecipient[]
  switch (plan.kind) {
    case 'RUN_SUBMITTED': {
      const excluded = new Set(plan.excludeUserIds)
      chosen = active.filter((user) => can(user.role, 'payroll-run:approve') && !excluded.has(user.id))
      break
    }
    case 'RUN_APPROVED': {
      const excluded = new Set(plan.excludeUserIds)
      chosen = active.filter((user) => can(user.role, 'payroll-run:finalize') && !excluded.has(user.id))
      break
    }
    case 'RUN_SENT_BACK': {
      const wanted = new Set(plan.recipientUserIds)
      chosen = active.filter((user) => wanted.has(user.id))
      break
    }
  }
  return [...new Set(chosen.map((user) => user.id))]
}