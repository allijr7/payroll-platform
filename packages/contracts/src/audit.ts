export const AUDIT_ACTIONS = [
  'auth.login_succeeded',
  'auth.login_failed',
  'auth.password_changed',   // <- new
  'user.created',
  'user.role_changed',
  'user.deactivated',
  'user.reactivated',
  'organization.updated',
  'department.created',
  'department.renamed',
  'department.deactivated',
  'department.reactivated',
  'employee.created',
  'employee.updated',
  'employee.status_changed',
  'employee.login_linked',
  'employee.login_unlinked',
  'contract.created',
  'contract.updated',
  'pay_item.created',
  'pay_item.revised',
  'pay_item.ended',
  'payroll_input.created',
  'payroll_input.updated',
  'payroll_input.deleted',
  'payroll_run.created',
  'payroll_run.calculated',
  'payroll_run.submitted',
  'payroll_run.approved',
  'payroll_run.rejected',
  'payroll_run.finalized',
  'payroll_run.cancelled',
  'payslip.downloaded',
  'report.exported',
  'email.retried',
] as const

export type AuditAction = (typeof AUDIT_ACTIONS)[number]

export interface AuditLogEntry {
  id: string
  action: string
  actorUserId: string | null
  actorEmail: string | null
  entityType: string
  entityId: string | null
  metadata: Record<string, unknown> | null
  ipAddress: string | null
  createdAt: string
}

export interface AuditLogPage {
  entries: AuditLogEntry[]
  nextCursor: string | null
}
