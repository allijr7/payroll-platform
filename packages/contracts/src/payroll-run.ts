import { sumMoney } from './money'
import type { PayrollIssue, PayrollResult } from './payroll-engine'

// A payroll run is one month's payroll for the whole organization, moving through a fixed set of steps.
//
//   DRAFT -> CALCULATED -> PENDING_APPROVAL -> APPROVED -> FINALIZED
//
// A run can also go back to DRAFT when an approver rejects it, or be CANCELLED at any step before it is
// finalized. FINALIZED is the end: a finalized run never changes, and a mistake is corrected by a new,
// explicit adjustment rather than by editing history.
export const PAYROLL_RUN_STATUSES = ['DRAFT', 'CALCULATED', 'PENDING_APPROVAL', 'APPROVED', 'FINALIZED', 'CANCELLED'] as const
export type PayrollRunStatus = (typeof PAYROLL_RUN_STATUSES)[number]

export const PAYROLL_RUN_STATUS_LABELS: Record<PayrollRunStatus, string> = {
  DRAFT: 'Draft',
  CALCULATED: 'Calculated',
  PENDING_APPROVAL: 'Waiting for approval',
  APPROVED: 'Approved',
  FINALIZED: 'Finalized',
  CANCELLED: 'Cancelled',
}

// What can follow what. The database enforces the same table, so no bug in the app can skip a step.
export const RUN_TRANSITIONS: Record<PayrollRunStatus, readonly PayrollRunStatus[]> = {
  DRAFT: ['CALCULATED', 'CANCELLED'],
  CALCULATED: ['PENDING_APPROVAL', 'CANCELLED'],
  PENDING_APPROVAL: ['APPROVED', 'DRAFT', 'CANCELLED'],
  APPROVED: ['FINALIZED', 'CANCELLED'],
  FINALIZED: [],
  CANCELLED: [],
}
export const canTransition = (from: PayrollRunStatus, to: PayrollRunStatus): boolean => RUN_TRANSITIONS[from].includes(to)

// The things a person can do to a run, the steps each is allowed from, and where it leads
export type RunAction = 'calculate' | 'submit' | 'approve' | 'reject' | 'finalize' | 'cancel'
export const RUN_ACTIONS: Record<RunAction, { from: readonly PayrollRunStatus[]; to: PayrollRunStatus }> = {
  calculate: { from: ['DRAFT', 'CALCULATED'], to: 'CALCULATED' }, // calculating again is allowed until it is submitted
  submit: { from: ['CALCULATED'], to: 'PENDING_APPROVAL' },
  approve: { from: ['PENDING_APPROVAL'], to: 'APPROVED' },
  reject: { from: ['PENDING_APPROVAL'], to: 'DRAFT' },
  finalize: { from: ['APPROVED'], to: 'FINALIZED' },
  cancel: { from: ['DRAFT', 'CALCULATED', 'PENDING_APPROVAL', 'APPROVED'], to: 'CANCELLED' },
}
export const actionAllowed = (action: RunAction, status: PayrollRunStatus): boolean => RUN_ACTIONS[action].from.includes(status)

// A cancelled run no longer holds its month. Every other run does: only one may exist per month.
export const isLive = (status: PayrollRunStatus): boolean => status !== 'CANCELLED'

// Once a run is submitted for approval, the month's payroll inputs are locked: what the approver sees is what is paid.
export const INPUT_LOCKING_STATUSES: readonly PayrollRunStatus[] = ['PENDING_APPROVAL', 'APPROVED', 'FINALIZED']
export const locksInputs = (status: PayrollRunStatus): boolean => INPUT_LOCKING_STATUSES.includes(status)

// Separation of duties: whoever prepared or submitted a run may not approve or finalize it, whatever their role.
export interface RunPreparers {
  preparedById: string
  submittedById: string | null
}
export const breaksSeparationOfDuties = (run: RunPreparers, userId: string): boolean =>
  userId === run.preparedById || userId === run.submittedById

export interface ActorRef {
  id: string
  email: string
}

export interface RunLineSummary {
  grossPay: string
  netPay: string
  paye: string
  employerCost: string
  errorCount: number // problems that stop the run going forward
  warningCount: number
}

// The few figures kept beside each employee's full calculation, for lists and totals
export function summarizeLine(result: PayrollResult): RunLineSummary {
  return {
    grossPay: result.grossPay,
    netPay: result.netPay,
    paye: result.paye,
    employerCost: result.employer.total,
    errorCount: result.issues.filter((i) => i.severity === 'ERROR').length,
    warningCount: result.issues.filter((i) => i.severity === 'WARNING').length,
  }
}

export interface RunTotals {
  employeeCount: number
  errorCount: number // how many employees have at least one error
  warningCount: number // how many employees have at least one warning
  totalGross: string
  totalNet: string
  totalPaye: string
  totalEmployerCost: string
}

export function summarizeRun(lines: RunLineSummary[]): RunTotals {
  return {
    employeeCount: lines.length,
    errorCount: lines.filter((l) => l.errorCount > 0).length,
    warningCount: lines.filter((l) => l.warningCount > 0).length,
    totalGross: sumMoney(lines.map((l) => l.grossPay)),
    totalNet: sumMoney(lines.map((l) => l.netPay)),
    totalPaye: sumMoney(lines.map((l) => l.paye)),
    totalEmployerCost: sumMoney(lines.map((l) => l.employerCost)),
  }
}

// A run with errors cannot be submitted: they must be fixed (or the person left out) first
export const hasBlockingErrors = (totals: Pick<RunTotals, 'errorCount'>): boolean => totals.errorCount > 0

export interface PayrollRunDto {
  id: string
  period: string // "2026-10"
  status: PayrollRunStatus
  preparedBy: ActorRef
  calculatedAt: string | null
  submittedBy: ActorRef | null
  submittedAt: string | null
  approvedBy: ActorRef | null
  approvedAt: string | null
  finalizedBy: ActorRef | null
  finalizedAt: string | null
  cancelledBy: ActorRef | null
  cancelledAt: string | null
  reason: string | null // why it was last rejected or cancelled
  totals: RunTotals
}

export interface PayrollRunLineDto extends RunLineSummary {
  id: string
  employeeId: string
  employeeNumber: string
  employeeName: string
  issues: PayrollIssue[]
}